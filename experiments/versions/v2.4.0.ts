import { versionExperiment } from "../../evals/_lib/experiments.ts";

export default versionExperiment({
  version: "2.4.0",
  summary: "修复跨普通列表父子任务引用与终态继承后的稳定版",
});
