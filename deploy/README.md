# 部署文件

| 文件 | 用途 |
|---|---|
| `nginx/campus2.local.conf` | macOS 本地演示/验收，监听 8088 |
| `nginx/campus2.conf` | Linux 生产模板，HTTPS + 反代 |
| `systemd/campus-api.service` | Linux systemd 服务 |
| `scripts/release.sh` | 生成发布 tar 包与 sha256 |
| `scripts/healthcheck.sh` | 健康检查 |
| `scripts/backup.sh` | MySQL + uploads 备份 |

完整部署与发布流程见 `docs/校园2.0-部署与发布方案.md`。
