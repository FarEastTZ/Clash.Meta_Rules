# Open in Flare

在 iPhone 上点击 X / Twitter 的帖子链接时，Egern 可以把浏览器里的链接交给 Flare。支持 `x.com`、`twitter.com`、它们的 `www` 和 `mobile` 子域名，以及 `/i/status/帖子 ID` 和 `/i/web/status/帖子 ID` 链接。图片链接保留 `/photo/序号`，视频链接打开所在的帖子。

## 安装

1. 在 iPhone 上把下面的地址添加到 Egern 的模块列表，启用 **Open in Flare**。

   ```text
   https://raw.githubusercontent.com/FarEastTZ/Clash.Meta_Rules/main/Egern/open-in-flare/open-in-flare.yaml
   ```

2. 在 Egern 启用 MITM，并在 iOS 安装及完全信任你自己的 Egern CA。如果已启用 MITM 并信任证书，可以直接使用。
3. 在 Flare 登录 X 账号。点开一条帖子测试，如果 Flare 弹出账号选择，可以选择账号并存为该网站的默认打开方式。

## 模块设置

| 设置 | 选项 | 行为 |
| --- | --- | --- |
| `OPEN_MODE` | `auto`（默认） | 自动尝试打开 Flare。若页面仍在，可手动打开 Flare、继续访问 X 或复制干净链接。 |
| `OPEN_MODE` | `button` | 显示同一组按钮，等你手动选择。适合会拦截自动跳转的内嵌浏览器。 |
| `OPEN_MODE` | `redirect` | 直接返回 HTTP `302` 并交给浏览器处理。若浏览器拦截，可到模块设置切回 `auto` 或 `button`。 |
| `OPEN_PROFILES` | `false`（默认）、`true` | 开启后也处理 X 个人主页。保留 `/home`、`/search`、`/login` 等站内入口。 |

在 Egern 的模块设置里切换即可。如果用 YAML 管理主配置，可以给模块设置环境变量：

```yaml
modules:
  - url: https://raw.githubusercontent.com/FarEastTZ/Clash.Meta_Rules/main/Egern/open-in-flare/open-in-flare.yaml
    env:
      OPEN_MODE: button
      OPEN_PROFILES: "false"
```

## 链接和网页回退

- `t.co` 短链由浏览器照常访问。最终跳到受支持的 X 页面时才触发模块，站外链接按原地址打开。
- 交给 Flare 或复制出去的链接会统一为 `https://x.com`，并清除 `s`、`t`、`ref_src`、`ref_url`、`twclid` 和 `utm_*`，保留其他参数。选择「继续访问 X 网页」会保留原网址和原参数，并短暂放行同一内容的后续跳转，避免网页再次被模块接管。
- 模块只处理识别为顶层网页导航的 GET 请求。登录、授权、私信和 API 路径照常打开，带预取信号或已知预览 UA 的请求会跳过。少数内嵌浏览器和预览服务可能发出相同的请求头，Egern 无法始终区分。
- Safari 可能询问是否打开 App。若内嵌浏览器也拦截手动打开，可选择该 App 的「在 Safari 中打开」，或在 Safari 分享菜单使用 Flare 自带的「在 Flare 中打开」。如果来源 App 直接调用系统链接而没有发出网页请求，模块无法接管。
