# CampusFlow 竞赛演示与部署验收清单

## 一、选定环境

- [ ] 正式联调使用授权的 MySQL、MQTT 和实物设备。核对 Android 服务地址与 Web API 指向同一环境，使用专用验收账号和教室并记录原状态。
- [ ] 独立演示使用 [README](../README.md) 的 CampusDemo 测试入口，在 backend 执行 `mvn spring-boot:test-run "-Dspring-boot.run.main-class=com.campusflow.CampusDemo"`。在 frontend 设置 `$env:CF_API_TARGET='http://127.0.0.1:18080'` 后执行 `npm.cmd run dev -- --host 127.0.0.1`。临时口令取自后端控制台。关闭进程后 H2 数据消失。此模式仅供 Web 演示。

## 二、正式部署前

- [ ] 记录提交号、后端包、Web dist、签名 APK 版本及回退包。备份数据库并验证可恢复。已有库不要重复执行首次建库脚本。
- [ ] 在 backend 用 JDK 21 执行 `mvn verify`，核对正式 JAR 使用 db/real-migration，确认 Flyway V1–V5 成功。db/migration 仅供测试。
- [ ] 新库应有 48 间停用教室。核实地址、容量、GCJ-02 坐标、开放日和时间后，仅启用已确认教室。
- [ ] 在 frontend 执行 `npm.cmd ci`、`npm.cmd test`、`npm.cmd run build`，部署 dist，检查 /api 代理、HTTPS、登录和页面刷新。
- [ ] 在 App 执行 `.\gradlew.bat assembleDebug assembleRelease testDebugUnitTest lintDebug lintRelease assembleDebugAndroidTest`。核对签名、地图加载和定位授权，勿直接分发 unsigned 包。
- [ ] 在断网的专用测试手机运行 `.\gradlew.bat connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.class=com.campus.StartupSmokeTest" "-Pandroid.testInstrumentationRunnerArguments.expectIme=true"`。确认两项均通过且无跳过。开启软键盘显示后检查窄屏、常规屏、深浅主题、键盘弹出和前后台切换。恢复网络设置。

## 三、五分钟演示顺序

| 时间 | 操作 | 验收标准 |
|---|---|---|
| 0–1 分钟 | 学生登录，确认起点，筛选教室 | 草稿等待轮询仍未生效，确认后列表与地图一致 |
| 1–2 分钟 | 打开详情，核对人数、噪声与时间 | 已绑定设备有实际读数，缺失或过期时显示未知 |
| 2–3 分钟 | 提交评价，管理员审核，学生刷新 | 公开列表仅展示已通过评价，个人页状态同步 |
| 3–4 分钟 | 两个独立管理员会话编辑同一条验收记录 | 旧版本提交提示冲突，重载后显示最新内容 |
| 4–5 分钟 | 展示设备记录与复检结果 | 区分已验证数据、独立演示和待验收项 |

独立演示用 demo_user 搜索一教 101。用 demo_admin 在两个浏览器会话中修改测试教室容量，演示冲突恢复及停用后搜索结果。没有实物读数时展示未知，勿将其解释为空闲。

## 四、ESP32 断网、补传与重连

- [ ] 使用专用验收设备与固定验收空间，禁止临时借用生产设备换绑。先确认空间未被其他设备占用（包括停用设备），或已绑定本次验收设备。记录设备 ID、固定空间、固件版本、初始人数和最后事件编号。观察连续遥测，再断开测试板专用网络，保持供电。
- [ ] 离线签到两次、签退一次，记录串口确认的三个事件和人数。确认写入后重启测试板，检查离线队列与人数是否恢复。出现 Event REJECTED 时停止并排查，未持久化事件不得计入补传样本。
- [ ] 恢复网络，确认 Wi-Fi 和 MQTT 重连。对照串口与后端记录，确认三个事件按序补传且各生效一次，最终人数比初始多一人。
- [ ] 断开并恢复测试 broker 连接，验证未确认事件重发不重复计数，历史补传不覆盖新遥测，设备恢复在线。
- [ ] 保留脱敏日志、时间戳、操作员、实际结果和证据位置。恢复网络，按现场流程补签退一次并核对人数回到初始值，保留固定绑定与上传历史，退出账号。发布异常时先确认数据库兼容性，再回退应用包。

已有上传记录的设备不能换绑或解绑（409 DEVICE_HAS_HISTORY）。确需迁移到其他空间时应停用旧设备，使用新设备 ID 绑定未占用的新空间。停用不会释放原绑定，不得删除历史记录来重置绑定。

未接入实物时将硬件项目标为待验收。后端集成测试只覆盖服务端接收行为。

## 五、复检与交接

- [ ] 在 backend 运行 `mvn "-Dtest=HardwareReceptionTest,CampusDemoTest,RealDatabaseIntegrationTest" test`。核对硬件接收、演示流程、真实库迁移三组结果，不能将其算作 ESP32 实机测试。
- [ ] 检查 App 的 `app/build/reports/lint-results-debug.html` 与 `lint-results-release.html`。保留高德 SDK 的 JNI、反射和资源保留规则。
- [ ] 保留 database/real-migrations 与 database/migrations，分别用于正式启动与隔离测试。frontend/dist 发布前核对版本，历史日志、Gradle 构建目录与缓存不纳入源码交付。

| 环境与版本 | 验收人及时间 | 通过项 | 未通过项及复现步骤 | 脱敏证据位置 |
|---|---|---|---|---|
| 手机型号、系统版本、APK | | | | |
| Web、后端、数据库版本 | | | | |
| 设备 ID、固件版本、broker | | | | |

## 六、2026-12-15 本机验收记录

| 项目 | 结果 |
|---|---|
| Android API 37 模拟器，420 dpi，1080×2400 和 840×1470 | 深色和浅色各跑两项，合计 8 次通过。离线登录可重试，账号前后台恢复正常，软键盘可见时可滚动到登录按钮 |
| Android 本地单元测试 | 45 项通过 |
| Android Lint | Debug 0 错误、15 警告，Release 0 错误、12 警告。涉及目标 API、依赖版本、重复标签及代码风格 |
| Spring Boot 专项测试 | 硬件接收 15 项、演示流程 1 项、真实库结构与迁移 4 项通过，使用隔离测试库 |
| 手机与 ESP32 | 待实机验收。未连接物理手机或开发板，未验证真实断网、跨重启补传及重连 |

## 七、2026-12-16 后端交付候选包

- 文件为 backend/target/campusflow-0.1.0.jar，SHA-256 为 285ee615d66645103582a189e912c7115a5cca06b4502e2592d45f7808e42a43。
- Maven clean verify 通过 65 项测试。包内正式迁移 V1–V5 与源码逐字节相同，无测试迁移和 CampusDemo 入口。
- 直接运行该 JAR 在独立 MySQL 9.4 空库完成启动，5 条迁移均成功，48 间教室全部停用，version 初值为 1，用户数为 0。验收关闭 MQTT，未部署至正式环境。
- 本记录按文件摘要标识本地候选包。冻结前须核对最终提交号，在对应版本重新构建并复核产物，记录实际发布包摘要。
