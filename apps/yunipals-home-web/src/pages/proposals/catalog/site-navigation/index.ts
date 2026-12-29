import { lazy } from "react";

import type { ProposalDefinition } from "../types";
import avatar from "./avatar.webp";
// The new home page, from the live site.
import cover from "./cover.webp";

export const proposal: ProposalDefinition = {
  title: "A home page and a menu for the whole site",
  summary:
    "The collection moves to its own address, a new home page shows everything you can do with Yunipals, and the menu groups the pages into Collection and Play.",
  author: {
    name: "Exochick Arno",
    avatar
  },
  publishedAt: "2026-12-20",
  cover,
  status: "accepted",
  Landing: lazy(() =>
    import("./Landing").then((module) => ({ default: module.Landing }))
  )
};
