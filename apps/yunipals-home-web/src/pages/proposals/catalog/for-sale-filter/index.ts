import { lazy } from "react";

import type { ProposalDefinition } from "../types";
import avatar from "./avatar.webp";

export const proposal: ProposalDefinition = {
  title: "Find what is for sale in one tap",
  summary:
    "Three ways to make the For sale filter easy: every listing at once, without a dialog or greyed-out fields, and a price range by currency.",
  author: {
    name: "Exochick Arno",
    avatar
  },
  publishedAt: "2026-12-16",
  status: "accepted",
  optionCount: 3,
  Landing: lazy(() =>
    import("./Landing").then((module) => ({ default: module.Landing }))
  )
};
