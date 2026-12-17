---
tags:
  - linux
  - kernel
  - performance
updated: 2026-05-08
---

# Linux epoll 与 io_uring 机制对比

高性能网络服务和存储引擎绕不开事件驱动 I/O 模型。`epoll` 在过去二十年支撑了 Nginx、Redis、Netty 等绝大多数网络框架，而 Linux 5.1 引入的 `io_uring` 则试图通过共享环形缓冲区统一解决网络与磁盘异步 I/O 的系统调用瓶颈。协议层传输特性可结合 [[HTTP3-and-QUIC-Notes]] 理解。

> [!IMPORTANT] 核心差异
> `epoll` 本质上是**就绪通知（Readiness-based）**模型，内核告知文件描述符可读/可写后，用户态仍需执行 `read`/`write` 系统调用拷贝数据；`io_uring` 是真正的**完成通知（Completion-based）**模型，通过双环形队列实现异步提交与零系统调用收割。

## 1. epoll 的两种触发模式与常见坑

- **Level-Triggered（LT，水平触发）**：只要内核缓冲区仍有数据可读，每次 `epoll_wait` 都会返回该 fd。编程容错率高，但在大连接数下重复通知开销略高。
- **Edge-Triggered（ET，边缘触发）**：仅在状态从不可读变为可读时通知一次，必须配合非阻塞 socket 循环 `read` 直到返回 `EAGAIN`。

使用 `epoll` 监听多 worker 共享的监听 socket 时，需要关注惊群效应（Thundering Herd）：现代 Linux 内核已为 `accept()` 修复了基础惊群，但在 `epoll_wait` 场景下推荐开启 `EPOLLEXCLUSIVE`（仅唤醒单个等待线程）或直接采用 `SO_REUSEPORT` 为每个线程分配独立 listen fd。

## 2. io_uring 架构速览

`io_uring` 在用户态与内核态之间通过 `mmap` 映射两块无锁环形队列（Ring Buffer）：

| 组件 | 方向 | 说明 |
| --- | --- | --- |
| Submission Queue (SQ) | User → Kernel | 用户态写入 SQE（I/O 请求描述符），更新 tail 指针 |
| Completion Queue (CQ) | Kernel → User | 内核完成操作后写入 CQE（结果与 `user_data`），更新 tail |
| `IORING_SETUP_SQPOLL` | 内核轮询线程 | 内核侧常驻线程轮询 SQ，热路径可做到零 `io_uring_enter` 系统调用 |

```c
// liburing 典型提交与收割骨架
struct io_uring ring;
io_uring_queue_init(256, &ring, 0);

struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
io_uring_prep_read(sqe, fd, buf, sizeof(buf), 0);
io_uring_sqe_set_data(sqe, req_ctx);

io_uring_submit(&ring);

struct io_uring_cqe *cqe;
io_uring_wait_cqe(&ring, &cqe);
handle_completion(io_uring_cqe_get_data(cqe), cqe->res);
io_uring_cqe_seen(&ring, cqe);
```

## 3. 为什么本地文件读写上 epoll 不适用？

普通磁盘文件描述符始终处于“就绪”状态，无法注册到 `epoll`（会直接返回 `EPERM`）。传统方案只能依赖线程池模拟异步读写或存在诸多限制的 Linux Native AIO（仅支持 `O_DIRECT` 且某些场景仍会阻塞）。`io_uring` 原生支持 Buffered I/O 与 Direct I/O 的真异步执行，并可配合 `IORING_REGISTER_BUFFERS` 固定内存页避免每次请求重新 pin 页表。

> [!WARNING] 安全与内核版本考量
> `io_uring` 早期内核版本（5.10 之前）曾暴露过多个高危提权漏洞，许多容器平台（如 Docker 默认 seccomp profile 或部分云厂商基线）默认禁用 `io_uring_setup` 系统调用。在生产引入前务必验证宿主机内核版本与容器安全策略，并检查 [[发布清单]] 中的内核特性兼容性门禁。
