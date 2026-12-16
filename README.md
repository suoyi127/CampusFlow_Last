# CampusFlow 校园学习空间

Android 与 Spring Boot 后端现仅使用真实 MySQL 数据库及硬件上报。正式迁移预置湖南科技大学第一教学楼 48 间真实教室的基础资料，初始全部停用。生产程序不预置演示账号或模拟设备，不生成模拟人数、噪声或虚拟到访，不提供模拟控制接口。

交付前请按[竞赛演示与部署验收清单](docs/delivery-checklist.md)逐项核对。

## 本机启动

环境：JDK 21、Maven 3.9、MySQL、MQTT broker。Android 工程位于同级 App 目录。

首次建库：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/initialize-real-database.ps1
```

脚本在本机提示输入 MySQL 管理员凭据，创建 campusflow 数据库及 campusflow_app 专用账号，随机应用数据库口令仅保存到被忽略的 backend/data/mysql-local.properties。首次启动后端时，Flyway 执行正式迁移，V2 导入 48 间教室，V3 校正楼栋坐标。此时学生搜索为空属于正常现象，须由数据管理员核实开放日和时间后逐间启用，见下文「首次启用一教教室」。

构建和启动：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1
powershell -ExecutionPolicy Bypass -File scripts/start-backend-local.ps1
```

后端监听 8080，local 与正式配置均使用真实 MySQL。脚本加载 mysql-local.properties；local 配置同时加载 backend/data/checkin-local.properties 连接实际 MQTT。首次启动按提示创建服务器管理员，已有管理员直接回车，不重置其密码。

2026-10-26 已初始化真实数据库并创建 admin。随机登录密码保存在本机 backend/data/admin-login.properties，不提交到版本控制。正在运行的后端日志位于 backend/data/server-real.out.log 与 server-real.err.log。

## Android 手机访问

Android 默认连接 `https://139.159.155.248`，构建时确定服务地址，应用内没有服务器切换或演示模式。调试包读取 `DEBUG_BACKEND_BASE_URL`，发布包读取 `RELEASE_BACKEND_BASE_URL`。优先级依次为 Gradle 属性、环境变量、App 工程的 local.properties。仅接受手机可达且证书受信任的 HTTPS 根地址，可带端口，不要附加 /api、查询参数或片段。Android 禁止明文流量，仅转发本机 HTTP 8080 端口无法连接。

独立联调时，先为测试后端配置 HTTPS 入口，将 `TEST_BACKEND_BASE_URL` 设为对应根地址（Gradle 属性或环境变量），在 App 目录执行 `.\gradlew.bat -PtestBackend=true :app:assembleDebug` 并安装新包。缺少测试地址时构建会停止。此选项不修改发布包。核对 Web 的 API 代理与手机使用同一套后端和数据库。

客户端已集成高德地图、地点搜索、地图选点和前台定位，使用 GCJ-02 坐标。首次使用需同意高德服务说明，定位需授予前台位置权限，未授权时仍可搜索地点并确认起点。检查高德 Key 与包名、实际签名 SHA1 的绑定，详见 [Android 工程说明](../App/README.md)。

## 数据与权限

公开注册创建 USER；SERVER_ADMIN 创建真实 DATA_ADMIN 账号，后者录入真实空间、发现设备并绑定。三角色互不继承。新库的 48 间教室初始均停用，学生端搜索为空，设备发现列表取决于实际联网情况，不能用空列表证明硬件联调完成。

硬件经 MQTT checkin/+/events 与 checkin/+/telemetry 上传，后端在事务提交后确认。设备上线后进入发现列表，绑定后接收事实记录。无设备、离线、过期或无效读数返回未知；不回退到旧模拟表。服务器概况和设备在线状态均只读。

新库使用 database/real-migrations，由 Flyway 自动建表，不含示例业务记录或模拟表。database/migrations 保留作历史迁移与隔离测试资源，不打包到生产 JAR；已有旧库迁移需单独规划，不能直接切换 Flyway 路径。

## 测试和接口

2026-12-16 软件验收记录：后端 `mvn clean verify` 通过 65 项测试，Android 通过 45 项本地单元测试，Web 通过 45 项自动化测试。正式 JAR 已在独立 MySQL 空库验证 V1–V5 迁移。上述结果不覆盖正式签名的高德授权、手机与 ESP32 实物闭环或生产规模压测。详见[交付验收清单](docs/delivery-checklist.md)。

- [认证与空间接口](docs/contracts/initial-api.md)
- [评价接口](docs/contracts/reviews-api.md)
- [真实服务器管理接口](docs/contracts/system-admin-api.md)
- [真实数据检查接口](docs/contracts/simulation-api.md)
- [硬件接收协议](docs/contracts/hardware-api.md)
- [当前业务数据结构](docs/data-structures.md)

Web 展示真实设备上报状态。历史模拟控制功能已移除，未绑定设备时人数和噪声显示为未知。

## 个性化自习推荐

Spring Boot 的定时任务每轮处理至多 12 个有新增、修改或撤回评价的账号，间隔默认 15 分钟。每个账号最多读取最近 30 条未撤回且含文字的评价，由模型生成偏好维度、强度和证据引用，校验后将结果持久化到 MySQL 的 `user_study_profile`。模型请求包含评分、评价文字和临时序号。生成失败的账号至少间隔 30 分钟后重试。

在后端进程环境中设置以下变量启用模型任务。

| 变量 | 用途 |
| --- | --- |
| `CF_STUDY_PROFILE_ENABLED` | 设为 `true` 启用，默认关闭 |
| `CF_STUDY_PROFILE_ENDPOINT` | 兼容 Chat Completions 的完整请求地址，生产地址使用 HTTPS，本机模型可使用 `http://127.0.0.1` |
| `CF_STUDY_PROFILE_MODEL` | 服务端配置的模型 ID |
| `CF_STUDY_PROFILE_API_KEY` | 模型服务的 Bearer 密钥，仅在后端设置；本机免鉴权模型可留空 |
| `CF_STUDY_PROFILE_INTERVAL` | 任务的固定间隔，默认 `PT15M` |

Android 的「为我推荐」读取当前账号的 `/api/user/recommendation-profile`，再用当次获取的开放状态、空位和噪声选择教室。优先使用服务端画像。画像为空或接口返回 404 时，Android 使用本人最近一页评价（最多 100 条）在本地推断偏好。仍无有效偏好时按通用标准推荐。其他请求错误不会被当作空画像。画像接口请求和教室推荐请求均不触发模型调用。

## 首次启用一教教室

正式迁移 V1–V5 导入 48 间停用教室，楼栋位置为高德 GCJ-02，未预设真实开放日。使用数据管理员登录空间管理，选择已核实的房号，点击「编辑」。核对容量、地址和坐标，选择实际开放日（周 1 至周 7 分别表示周一至周日），填写开放、关闭时间或勾选全天开放，更新说明中的待核实内容，再切换「启用」并保存。未核实的房间保持停用。

普通用户从湖南科技大学第一教学楼出发，搜索该房号。非开放时段请取消仅看开放空间，并清空预计开始时间和时长。未绑定硬件时人数和噪声未知，请先取消相关筛选。若提示版本冲突，刷新列表、重新核对后再保存。部署时后端与管理端一起更新，PUT /api/data/spaces/{id} 需要携带列表返回的 version。

## 独立本机演示与复验

在 backend 目录用 JDK 21 执行以下命令。测试入口在独立 H2 内存库中执行正式 V1 至 V5 迁移，仅启用一教 101，全天开放仅用于演示。关闭服务后数据消失，正式部署不包含该入口。

```powershell
mvn spring-boot:test-run "-Dspring-boot.run.main-class=com.campusflow.CampusDemo"
```

在 frontend 目录另开 PowerShell，运行以下命令。在本机浏览器打开 http://127.0.0.1:5173，使用后端终端显示的临时密码。

```powershell
$env:CF_API_TARGET='http://127.0.0.1:18080'
npm.cmd run dev -- --host 127.0.0.1
```

用 demo_user 搜索一教 101。用 demo_admin 在两个独立浏览器会话打开同一教室，先在第一处调整容量并保存，再在第二处提交旧表单。应提示版本冲突。刷新后核对最新容量，再停用该教室，普通用户刷新后不再看到它。演示库不伪造设备读数。

仅检查启动和种子数据时，在 Maven 命令末尾增加 "-Dspring-boot.run.arguments=--verify"。自动化验收可运行 mvn test，CampusDemoTest 验证登录、搜索、版本冲突与重新提交。
