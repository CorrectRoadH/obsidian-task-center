---
tags:
  - networking
  - http3
  - quic
updated: 2026-05-12
---

# HTTP/3 与 QUIC 协议实践笔记

HTTP/3 彻底放弃了沿用三十年的 TCP 传输层，改为构建在基于 UDP 的 QUIC（RFC 9000）协议之上。其核心目标是在高丢包、弱网切换和移动设备场景下，同时消除传输层与 HTTP 层的队头阻塞（Head-of-Line Blocking），并把安全握手延迟压缩至 1-RTT 甚至 0-RTT。安全握手细节可结合 [[TLS-1.3-Handshake]] 对比。

> [!NOTE] 为什么 TCP 无法彻底解决队头阻塞？
> 在 HTTP/2 中，尽管应用层划分了多个独立 Stream，但底层仍复用同一条严格有序的 TCP 连接；只要其中一个数据包丢失，内核协议栈就必须等待该包重传完成，导致同一连接上的所有其余 Stream 全部卡住等待交付。

## 1. QUIC 的核心改进

1. **Stream 级独立可靠传输**：QUIC 将流控制和丢包恢复下沉到各个独立的 Stream 内部，Stream A 丢包重传不再阻塞 Stream B 的数据交付给应用层。
2. **连接迁移（Connection Migration）**：TCP 依赖四元组 `(src_ip, src_port, dst_ip, dst_port)` 标识连接；QUIC 改用 64 位以上的 `Connection ID (CID)`。当手机从 Wi-Fi 切换到 5G 网络导致源 IP 变化时，只要持有有效 CID 与认证数据，连接即可无缝延续而无需重新握手。
3. **内置加密与防协议僵化**：QUIC 将 TLS 1.3 加密握手内嵌到传输层帧中，几乎所有传输头（包号、ACK 帧等）都被加密，避免中间网络设备（Middlebox）识别并篡改协议扩展字段。

## 2. HTTP/1.1 vs HTTP/2 vs HTTP/3 对比

| 特性 | HTTP/1.1 | HTTP/2 | HTTP/3 |
| --- | --- | --- | --- |
| 传输层协议 | TCP + TLS | TCP + TLS | UDP + QUIC (内置 TLS 1.3) |
| 多路复用 | 否（依赖并发连接） | 是（存在 TCP 层 HoL） | 是（流间彻底独立） |
| 头部压缩算法 | 无 | HPACK（强依赖有序） | QPACK（支持乱序解码） |
| 握手往返耗时 | TCP 1-RTT + TLS 1~2-RTT | TCP 1-RTT + TLS 1-RTT | 首次 1-RTT，会话复用 0-RTT |

## 3. 生产落地常见问题与排查

在接入层（如 Envoy、Nginx 或 CDN 边缘节点）开启 HTTP/3 时，常遇到以下环境约束：

- **UDP 限速与阻断**：部分企业防火墙或运营商对 UDP 443 端口存在严格 QoS 限速甚至直接丢包，因此必须通过响应头 `Alt-Svc: h3=":443"; ma=86400` 引导支持客户端升级，并保持 HTTP/2 over TCP 作为平滑回退通道（Happy Eyeballs 竞速）。
- **CPU 开销偏高**：传统 TCP 分片卸载（TSO/GRO）成熟，而早期 UDP 用户态协议栈处理单包开销较高；需启用内核 UDP GSO（Generic Segmentation Offload）与 `SO_REUSEPORT` 多队列绑定以降低单核瓶颈，I/O 调度机制可参考 [[Linux-Epoll-and-IO-Uring]]。

```nginx
server {
    listen 443 ssl;
    listen 443 quic reuseport;
    http2 on;

    # 声明支持 HTTP/3 且缓存有效期为 24 小时
    add_header Alt-Svc 'h3=":443"; ma=86400' always;
}
```

> [!WARNING] 0-RTT 重放风险
> QUIC 的 `0-RTT` Early Data 允许客户端在首个数据包就携带 HTTP 请求，但该数据不具备前向保密性且可能被中间人重放。网关层应严格限制仅对幂等的 `GET` / `HEAD` 请求开放 0-RTT，非幂等写入接口必须拒绝或返回 `425 Too Early`。
