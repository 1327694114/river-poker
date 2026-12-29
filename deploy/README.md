# River Poker 联机部署

此包包含构建好的网页、房间服务和 Docker 配置。目标机器装好 Docker 和 Compose 即可，首次构建需能拉取镜像。请在解压目录操作。

## 本机试用

运行 `docker compose up -d --build`，访问 [本机牌桌](http://127.0.0.1:4180/)，点「联机游戏」。邀请链接仅限本机，可用另一个浏览器窗口测试。Mac 应用也能通过「联机游戏 → 互联网」连接这个地址。原有「局域网」仍用 Mac 的 4173 端口，房间互相独立。

运行 `docker compose ps` 查看状态，`docker compose down` 停止。本机配置仅绑定 127.0.0.1，未设置开房密钥。

## 云端部署

1. 将专用域名解析到云服务器。放通 TCP 80、443，按需放通 UDP 443。确保没有其他应用占用这些端口。默认配置让 Caddy 直接接收外部请求，服务容器的 4180 不对外开放。
2. 将压缩包复制到服务器，进入专用目录，执行以下命令。把示例域名换成自己的域名。首次部署生成密钥，更新已有部署时保留自己的 .env。

```sh
tar -xzf river-poker-docker.tar.gz
umask 077
echo RIVER_DOMAIN=poker.example.com > .env
echo RIVER_HOST_KEY=$(openssl rand -hex 20) >> .env
docker compose -f compose.cloud.yaml config -q
docker compose -f compose.cloud.yaml up -d --build
docker compose -f compose.cloud.yaml ps
```

3. 等待 Caddy 获取证书。打开 `https://你的域名/healthz` 应返回 `{"ok":true,"mode":"internet"}`。若未就绪，运行 `docker compose -f compose.cloud.yaml logs --tail 80` 检查。
4. 浏览器打开 `https://你的域名/`，点「联机游戏 → 创建房间」，或在 Mac 应用选择「互联网」填入同一 HTTPS 根地址。用 .env 中的 RIVER_HOST_KEY 开房，房间密码可留空自动生成。只给朋友分享邀请链接、二维码或房号与房间密码。链接持有人能直接加入，请勿公开分享开房密钥或 .env。
5. 更新时解压新版本后再次执行上面的 up 命令。停止用 `docker compose -f compose.cloud.yaml down`。请保留证书卷。

## 数据范围

一个 Node 进程管理一组房间。房间、座位和补码账只在内存中，升级或重启会结束牌局，请先结束游戏再更新。掉线后原标签页可在 90 秒内重连，主动离开即释放座位。每人首次入座不记账，输光后下一手按初始筹码补码并累计记为负数，无需还款。仅使用游戏筹码。
