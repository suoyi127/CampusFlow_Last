package com.campusflow.recommendation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:study_profiles;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
@Transactional
class StudyPreferenceIntegrationTest {
    @Autowired com.campusflow.auth.AccountService accounts;
    @Autowired StudyPreferenceStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;

    @Test void workerPersistsOneProfileAndReusesItUntilTheSourceChanges() throws Exception {
        long user = addReview();
        var requests = new AtomicInteger();
        var posted = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                requests.incrementAndGet();
                posted.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                var modelContent = """
                    {"preferences":[{"aspect":"QUIET","direction":"AVOID","strength":5,"evidence":[1]}]}
                    """;
                var body = json.writeValueAsBytes(Map.of("choices", List.of(Map.of("message", Map.of("content", modelContent)))));
                exchange.sendResponseHeaders(200, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        try {
            var model = new StudyPreferenceModel(json, true,
                "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/chat/completions", "test-model", "");
            var worker = new StudyPreferenceScheduler(store, model);
            worker.refresh();
            assertEquals(0, requests.get());
            var unauthorized = otherUser();
            assertTrue(store.pending(12, Set.of(unauthorized)).isEmpty());
            org.springframework.test.util.ReflectionTestUtils.setField(model, "allowedUsers", Set.of(user));
            worker.refresh();
            worker.refresh();

            assertEquals(1, requests.get());
            var request = json.readTree(posted.get());
            var requestReview = json.readTree(request.at("/messages/1/content").asText()).at("/reviews/0");
            var fields = new java.util.HashSet<String>();
            requestReview.fieldNames().forEachRemaining(fields::add);
            assertEquals(Set.of("index", "environment_score", "facility_score", "content"), fields);
            assertEquals("太吵，找不到插座", requestReview.path("content").asText());

            var profile = store.current(user);
            var preference = profile.preferences().getFirst();
            assertEquals(StudyPreferenceProfile.Aspect.QUIET, preference.aspect());
            assertEquals(StudyPreferenceProfile.Direction.AVOID, preference.direction());
            assertEquals(5, preference.strength());
            assertEquals(store.history(user).getFirst().id(), preference.evidenceReviewIds().getFirst());
            assertTrue(store.current(unauthorized).preferences().isEmpty());
            assertTrue(store.pending(12).isEmpty());

            // 模拟撤回授权：持久化画像仍存在，但相同登录身份不再能通过接口读出。
            var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders
                .standaloneSetup(new StudyPreferenceController(store, accounts, model)).build();
            var principal = new org.springframework.security.authentication.TestingAuthenticationToken("student", null, "ROLE_USER");
            var path = "/api/user/recommendation-profile";
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).principal(principal))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.preferences[0].aspect").value("QUIET"));
            org.springframework.test.util.ReflectionTestUtils.setField(model, "allowedUsers", Set.of());
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).principal(principal))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.preferences").isEmpty());
            assertFalse(store.current(user).preferences().isEmpty());
            org.springframework.test.util.ReflectionTestUtils.setField(model, "allowedUsers", Set.of(user));

            jdbc.update("UPDATE space_review SET status = 'WITHDRAWN' WHERE user_id = ?", user);
            store.markChanged(user);
            assertTrue(store.current(user).preferences().isEmpty());
            worker.refresh();
            assertEquals(1, requests.get());
            assertTrue(store.pending(12).isEmpty());

            // 检查实际发出的 HTTP 请求体，避免只测试脱敏函数却遗漏调用点。
            var sensitive = "电话13812345678，账号学生小明，邮箱test@example.org，" + "安静🌿".repeat(120);
            model.infer(List.of(new StudyPreferenceStore.InputReview(1, 2, 4, sensitive)));
            var payload = posted.get();
            for (String raw : List.of("13812345678", "学生小明", "test@example.org", sensitive))
                assertFalse(payload.contains(raw));
            var sent = json.readTree(json.readTree(payload).at("/messages/1/content").asText())
                .at("/reviews/0/content").asText();
            assertTrue(sent.contains("安静"));
            assertEquals("安静", sent);
        } finally {
            server.stop(0);
        }
    }

    @Test void revisionAndLeasePreventLateResultsFromReplacingAnEditedProfile() throws Exception {
        long user = addReview();
        var first = store.pending(12).getFirst();
        assertTrue(store.claim(first, "worker-one", Duration.ofMinutes(2)));
        assertFalse(store.claim(first, "worker-two", Duration.ofMinutes(2)));

        var model = new StudyPreferenceModel(json, false, "", "", "");
        var profile = model.decode("""
            {"preferences":[{"aspect":"QUIET","direction":"AVOID","strength":4,"evidence":[1]}]}
            """, store.history(user));
        store.markChanged(user);
        store.complete(first, "worker-one", profile);
        store.release(user, "worker-one");

        assertTrue(store.current(user).preferences().isEmpty());
        var revised = store.pending(12).getFirst();
        assertEquals(first.revision() + 1, revised.revision());
        assertTrue(store.claim(revised, "worker-two", Duration.ofMinutes(2)));
        store.retry(revised, "worker-two", Duration.ofMinutes(30));
        store.release(user, "worker-two");
        assertTrue(store.pending(12).isEmpty());
    }

    @Test void inventedEvidenceAndExtraOutputAreRejected() {
        long user = addReview();
        var model = new StudyPreferenceModel(json, false, "", "", "");
        var history = store.history(user);
        assertThrows(IOException.class, () -> model.decode("""
            {"preferences":[{"aspect":"QUIET","direction":"AVOID","strength":5,"evidence":[99]}]}
            """, history));
        assertThrows(IOException.class, () -> model.decode("{\"preferences\":[]} extra", history));
    }

    @Test void intensifierShouldNotSuppressPositiveFeature() {
        assertEquals("安静，宽敞", StudyPreferenceModel.sanitize("这里非常安静，教室非常宽敞"));
        assertEquals("嘈杂，座位少，拥挤", StudyPreferenceModel.sanitize("非常吵，座位少，非常拥挤"));
    }

    @Test void negativeSuffixMustNotProducePositiveFeature() {
        assertEquals("", StudyPreferenceModel.sanitize("安静谈不上，座位充足是不可能的，有插座是假的，宽敞倒是谈不上"));
        assertEquals("有插座", StudyPreferenceModel.sanitize("安静谈不上，但有插座"));
    }

    @Test void networkStabilityComplaintMustNotBecomePositive() {
        assertEquals("网络差", StudyPreferenceModel.sanitize("网络稳定性很差，网络不稳定"));
    }

    @Test void negatedFeaturesPreserveMeaning() {
        assertEquals("不安静", StudyPreferenceModel.sanitize("这里不够安静"));
        assertEquals("人少", StudyPreferenceModel.sanitize("这里不拥挤"));
        assertEquals("不宽敞", StudyPreferenceModel.sanitize("教室并不宽敞"));
        assertEquals("", StudyPreferenceModel.sanitize("空调不太冷，教室没有想象中那么拥挤"));
        assertEquals("插座少", StudyPreferenceModel.sanitize("插座少得可怜"));
    }

    @Test void onlyStudyFeaturesLeaveTheServer() {
        assertEquals("安静，没有插座", StudyPreferenceModel.sanitize(
            "我叫李明，住在东区二栋，联系一三八零零零零，环境安静，没有插座。"));
        assertEquals("", StudyPreferenceModel.sanitize("我是张三，明晚在宿舍楼下等我"));
        assertEquals("不安静", StudyPreferenceModel.sanitize("不安静".repeat(500)));
    }

    private long addReview() {
        long user = jdbc.queryForObject("SELECT id FROM sys_user WHERE username = 'student'", Long.class);
        jdbc.update("""
            INSERT INTO space_review(user_id, space_id, environment_score, facility_score, content, status, updated_at)
            VALUES (?, 6, 1, 2, '太吵，电脑也找不到插座', 'APPROVED', CURRENT_TIMESTAMP)
            """, user);
        store.markChanged(user);
        return user;
    }

    private long otherUser() {
        jdbc.update("""
            INSERT INTO sys_user(username, password_hash, role, enabled, created_at)
            VALUES ('preference_other', 'test-hash', 'USER', TRUE, CURRENT_TIMESTAMP)
            """);
        return jdbc.queryForObject("SELECT id FROM sys_user WHERE username = 'preference_other'", Long.class);
    }
}
