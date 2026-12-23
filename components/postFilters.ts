// Shared by the /posts server page and the client list (no "use client" here).
export type Filters = {
  q: string;
  status: string;
  view: string;
  platform: string;
  account: string;
  brand: string;
  tag: string;
  assignee: string;
  open: string;
};

export const FILTER_KEYS: (keyof Filters)[] = ["q", "status", "view", "platform", "account", "brand", "tag", "assignee", "open"];
