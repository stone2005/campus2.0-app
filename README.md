# campus2.0-app

校内网 2.0 应用代码仓库。

> 课程资料、设计稿和备课记录在独立仓库：  
> https://github.com/stone2005/campus2.0-course

## 目录

| 目录 | 内容 |
|---|---|
| `web/` | 用户端与管理端页面，原生 HTML/CSS/ES Module，无需构建 |
| `server/` | Node.js 24 + Express 5 API、MySQL 迁移与测试 |
| `deploy/` | Nginx、systemd、发布/健康检查/备份脚本 |
| `docs/` | 需求、技术架构、详细设计、部署与发布方案 |

## 本地运行

如果还没有本地配置：

```bash
cp server/.env.example server/.env
# 编辑 server/.env，填写本地数据库密码和密钥
```

安装依赖、迁移、初始化管理员、启动：

```bash
npm --prefix server ci
npm --prefix server run migrate
npm --prefix server run seed:admin
npm --prefix server start
```

本地 Nginx 入口参考 `deploy/nginx/campus2.local.conf`，默认监听 `8088`，反向代理到 `3100`。

## 本地运行数据

上传文件、备份、发布包不放进代码仓库。当前工作区约定放在同级的 `local/`：

```text
../local/
├── shared/uploads/
├── backups/
├── dist/
└── logs/
```

`server/.env` 中：

```env
UPLOAD_DIR=../../local/shared/uploads
```

备份示例：

```bash
CAMPUS_ROOT="$PWD" \
ENV_FILE="$PWD/server/.env" \
BACKUP_DIR="../local/backups" \
./deploy/scripts/backup.sh
```

发布包示例：

```bash
OUT_DIR="../local/dist" ./deploy/scripts/release.sh v1.1.0
```

## 测试

```bash
npm --prefix server test
```

## 部署

- 本地与域名部署：`docs/校园2.0-部署与发布方案.md`
- 阿里云 ECS（Ubuntu 24）：`docs/校园2.0-阿里云ECS-Ubuntu24部署手册.md`
- 当前 IP 实例：`docs/校园2.0-阿里云ECS-8.148.183.90-部署手册.md`

## 禁止提交

- `server/node_modules/`
- `server/.env`
- `server/uploads/`
- `server/test/uploads/`
- `dist/`
- `backups/`
- 任何证书、私钥、数据库导出文件
