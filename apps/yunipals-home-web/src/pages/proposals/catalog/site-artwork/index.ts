import { proposalPreviews } from "@/lib/social/proposals";
import { lazy } from "react";

import type { ProposalDefinition } from "../types";
import avatar from "./avatar.webp";

export const proposal: ProposalDefinition = {
  title: proposalPreviews["site-artwork"].title,
  summary: proposalPreviews["site-artwork"].description,
  author: {
    name: "Exochick Arno",
    avatar
  },
  publishedAt: "2026-12-29",
  cover: "/images/yunipals-ethereum-banner.webp",
  Landing: lazy(() =>
    import("./Landing").then((module) => ({ default: module.Landing }))
  )
};
