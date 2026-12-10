/** A list of names cut to fit a layout: the names shown, and "+N more" for the rest when any are left out. */
export interface NamedList {
  named: string[];
  /** Absent when every name fits. */
  more?: string;
}

/** Keeps the first `limit` names and sums up the rest as "+N more", so a long list never breaks its layout. */
export const truncateNames = (names: string[], limit: number): NamedList => {
  const remaining = names.length - limit;
  return {
    named: names.slice(0, limit),
    ...(remaining > 0 && { more: `+${remaining} more` }),
  };
};
