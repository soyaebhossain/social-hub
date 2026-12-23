import type { Role } from "../db/schema";

/** Shared by server and browser, so keep it free of server-only imports. */
export const PERMISSIONS = {
  "post.view": "পোস্ট, ক্যালেন্ডার, অ্যানালিটিক্স ও ইনবক্স দেখা",
  "post.comment": "পোস্টে মন্তব্য করা",
  "post.create": "পোস্ট লেখা, ড্রাফট, শিডিউল, AI ও মিডিয়া লাইব্রেরি",
  "post.retry": "ব্যর্থ পোস্ট আবার চেষ্টা করা",
  "post.approve": "পোস্ট অনুমোদন/প্রত্যাখ্যান (অনুমোদন ছাড়াই সরাসরি পাবলিশ)",
  "post.manage_all": "অন্যের পোস্ট ও মিডিয়া এডিট/বাতিল করা",
  "inbox.reply": "ইনবক্সে মন্তব্যের উত্তর দেওয়া",
  "accounts.manage": "সোশ্যাল অ্যাকাউন্ট, ব্র্যান্ড ও ক্লায়েন্ট লিংক",
  "team.manage": "টিম সদস্য, Role, সেটিংস, API key ও Webhook",
  "audit.view": "অডিট লগ দেখা",
} as const;

export type Permission = keyof typeof PERMISSIONS;

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: Object.keys(PERMISSIONS) as Permission[],
  manager: ["post.view", "post.comment", "post.create", "post.retry", "post.approve", "post.manage_all", "inbox.reply", "audit.view"],
  editor: ["post.view", "post.comment", "post.create", "post.retry", "inbox.reply"],
  viewer: ["post.view", "post.comment"],
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  editor: "Editor",
  viewer: "Viewer",
};

const RANK: Record<Role, number> = { viewer: 0, editor: 1, manager: 2, admin: 3 };

/** The weaker of two roles (an API key never has more rights than the person who made it). */
export function lowerRole(a: Role, b: Role): Role {
  return RANK[a] <= RANK[b] ? a : b;
}

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsOf(role: Role): Permission[] {
  return ROLE_PERMISSIONS[role];
}
