export interface LikeState {
  count: number;
  liked: boolean;
  /** `no` is a child or an organization's member. */
  can: "yes" | "sign-in" | "no";
}
