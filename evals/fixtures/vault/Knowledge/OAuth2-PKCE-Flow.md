---
tags:
  - security
  - oauth2
  - authentication
updated: 2026-05-11
---

# OAuth 2.0 PKCE 授权码流程详解

对于无法安全保密 `client_secret` 的公开客户端（如单页应用 SPA、桌面端 Electron/Tauri 应用与移动端 App），OAuth 2.1 已全面废弃隐式模式（Implicit Flow），要求统一采用 **Authorization Code Flow + PKCE**（Proof Key for Code Exchange, RFC 7636）。传输层加密与回调状态建模可配合 [[TLS-1.3-Handshake]] 与 [[TypeScript-Discriminated-Unions]] 阅读。

> [!IMPORTANT] PKCE 解决的核心威胁
> 在移动端或桌面端自定义 URL Scheme（如 `myapp://callback`）场景下，恶意应用可能劫持重定向拦截到 `authorization_code`。通过动态绑定一次性的 `code_verifier` 与 `code_challenge`，即使攻击者窃取了授权码，没有客户端内存中保存的原始 `code_verifier` 也无法向 Token 端点换取 Access Token。

## 1. 完整交互时序

```text
Client (SPA / App)               Authorization Server (IdP)
   │                                       │
   ├─ 1. 生成随机 code_verifier            │
   │     code_challenge = BASE64URL(SHA256(code_verifier))
   │                                       │
   ├─ 2. GET /authorize?response_type=code │
   │     &code_challenge=...&code_challenge_method=S256
   │     &state=csrf_nonce ───────────────▶│
   │                                       ├─ 3. 用户登录并同意授权
   │◀─ 4. 302 Redirect ?code=xyz&state=... ┤
   │                                       │
   ├─ 5. 校验 state 一致                   │
   ├─ 6. POST /oauth/token                 │
   │     grant_type=authorization_code     │
   │     &code=xyz&code_verifier=... ─────▶│
   │                                       ├─ 7. 验证 SHA256(verifier) == challenge
   │◀─ 8. 返回 access_token / id_token ────┤
```

## 2. 客户端生成 Challenge 参考实现

规范要求 `code_verifier` 为 43~128 位的高熵随机字符，必须使用 `S256` 摘要方法（生产禁止降级回 `plain`）：

```ts
export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = toBase64Url(bytes);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

function toBase64Url(buf: Uint8Array): string {
  return btoa(String.fromCharCode(...buf))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
```

## 3. 安全防护清单与参数对比

| 防护机制 | 防御的攻击类型 | 常见误区 |
| --- | --- | --- |
| `code_challenge_method=S256` | 授权码截获重放 | 为图省事使用 `plain`，导致流量嗅探下形同虚设 |
| `state` 随机绑定会话 | Login CSRF（登录跨站请求伪造） | 忘记在回调校验 `state` 或使用固定值 |
| `nonce`（OIDC） | ID Token 重放攻击 | 未校验解码后 JWT payload 中的 `nonce` |
| 精确匹配 `redirect_uri` | Open Redirect 令牌泄露 | 允许通配符后缀匹配或忽略路径校验 |

> [!WARNING] Refresh Token 存储与轮换
> 浏览器 SPA 若必须使用 Refresh Token，应优先交由 BFF（Backend-for-Frontend）托管并通过 `HttpOnly; Secure; SameSite=Lax` Cookie 维持会话；若纯前端直连 IdP，则需开启 **Refresh Token Rotation** 与重用检测（Reuse Detection），一旦发现旧 Refresh Token 被二次使用即吊销整个令牌家族，相关上线验证项见 [[发布清单]]。
