// AI 拆解的数据结构：单独放一个文件，方便客户端组件只引用类型而不打包服务端代码
export type PlanItem = {
  title: string;
  difficulty: number; // 1~5
  urgency: number; // 1~5
};

export type PlanResult = {
  items: PlanItem[];
  source: "ai" | "local"; // ai = 真实模型；local = 本地规则降级
  note?: string;
};
