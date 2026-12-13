export const aed = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;
export const pct = (n: number) => `${n}%`;
export const verdictLabel = (v: string) =>
  ({ within_limits: "Within limits", needs_larger_down_payment: "Needs a larger down payment", not_eligible: "Not eligible today" })[v] ?? v;
export const residencyLabel = (r: string) => ({ uae_national: "UAE national", expat_resident: "Expat resident", non_resident: "Non-resident" })[r] ?? r;
