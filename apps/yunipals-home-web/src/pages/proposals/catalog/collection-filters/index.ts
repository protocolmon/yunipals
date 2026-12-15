import { proposalPreviews } from "@/lib/social/proposals";
import { lazy } from "react";

import type { ProposalDefinition } from "../types";
import avatar from "./avatar.webp";
// Four Yunipal heads from their collection metadata artwork: Colchian
// Unidragon (Ethereum #2000000000000), Ghost Unidragon (Base
// #1000007000061), Ukrainian Unidonkey (Base #2) and Polygon Unifairy
// (Ethereum #1000588144), cropped as in the filter's Type pictures.
import cover from "./cover.webp";

export const proposal: ProposalDefinition = {
  title: proposalPreviews["collection-filters"].title,
  summary: proposalPreviews["collection-filters"].description,
  author: {
    name: "Exochick Arno",
    avatar
  },
  publishedAt: "2026-12-14",
  status: "accepted",
  cover,
  Landing: lazy(() =>
    import("./Landing").then((module) => ({ default: module.Landing }))
  )
};
