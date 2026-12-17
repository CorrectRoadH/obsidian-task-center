---
tags:
  - security
  - tls
  - networking
updated: 2026-05-09
---

# TLS 1.3 握手流程与性能特性

TLS 1.3（RFC 8446）大幅精简了密码套件并重构了握手状态机，将完整握手耗时从 TLS 1.2 的 2-RTT 压缩至 **1-RTT**，并移除了 RSA 静态密钥交换、SHA-1、CBC 模式以及静态 DH 等历史不安全算法。基于 QUIC 的内置 TLS 1.3 应用参见 [[HTTP3-and-QUIC-Notes]]，身份认证流水线参考 [[OAuth2-PKCE-Flow]]。

> [!IMPORTANT] 强制前向保密（Forward Secrecy）
> TLS 1.3 彻底废除了基于服务器私钥直接解密预主密钥的 RSA 密钥传输机制。所有密钥协商均强制采用临时椭圆曲线或有限域 Diffie-Hellman（`(EC)DHE`），确保即使服务器长期私钥未来泄露，攻击者也无法解密此前抓包留存的历史密文流量。

## 1. 1-RTT 完整握手过程

客户端在首个 `ClientHello` 中即通过 `key_share` 扩展主动猜测并附带自己生成的临时公钥（通常优先发送 `X25519`），省去了 TLS 1.2 中专门往返协商参数的 1 个 RTT：

```text
Client                                           Server
  │                                                │
  ├─ ClientHello                                   │
  │  + supported_versions (TLS 1.3)                │
  │  + key_share (X25519 pubkey) ─────────────────▶│
  │                                                ├─ 计算共享密钥 (Handshake Secret)
  │                                    ServerHello ◀┤
  │                           {EncryptedExtensions}◀┤
  │                     {Certificate / CertVerify} ◀┤  (以下全部加密传输)
  │                                     {Finished} ◀┤
  ├─ 计算密钥并验证证书签名                        │
  ├─ {Finished} + [Application Data] ─────────────▶│  (1-RTT 后客户端即可发业务请求)
  │                                                ├─ [NewSessionTicket]
```

如果客户端预猜的曲线服务器不支持（例如发了 `P-256` 而服务器只认 `X25519`），服务器会回复 `HelloRetryRequest` 退回 2-RTT 重试一次。

## 2. TLS 1.2 vs TLS 1.3 核心差异

| 维度 | TLS 1.2 | TLS 1.3 |
| --- | --- | --- |
| 首次完整握手 RTT | 2-RTT（False Start 可勉强 1-RTT） | 原生 1-RTT |
| 会话恢复延迟 | 1-RTT（Session ID / Ticket） | 支持 0-RTT Early Data |
| 证书传输加密 | 明文传输（暴露站点域名证书链） | 加密传输（`ServerHello` 之后全加密） |
| 密码套件数量 | 数十种组合（含弱加密算法） | 仅保留 5 种 AEAD 套件（如 `TLS_AES_128_GCM_SHA256`、`TLS_CHACHA20_POLY1305_SHA256`） |
| 重新协商（Renegotiation） | 支持（曾引发复杂安全漏洞） | 彻底移除，改用 `KeyUpdate` 轻量轮换密钥 |

## 3. 证书链校验与 OCSP Stapling 检查

线上更换证书后，常因缺失中间证书（Intermediate CA）或 OCSP Stapling 过期导致部分移动端客户端握手失败，排查时常用 OpenSSL 命令直连验证：

```bash
# 强制使用 TLS 1.3 测试握手耗时、协商套件与 OCSP 状态
openssl s_client -connect api.example.com:443 -tls1_3 -status -servername api.example.com </dev/null
```

> [!TIP] 会话票据（Session Ticket）密钥轮换
> 多实例负载均衡网关开启 TLS Session Resumption 时，所有网关节点必须共享同一套动态轮换的 Session Ticket Encryption Key（STEK），否则跨节点命中会导致会话恢复退化为完整握手；同时 STEK 建议每 12~24 小时自动轮换并保留上一周期密钥用于平滑过渡，防止票据长期泄露削弱前向保密。
