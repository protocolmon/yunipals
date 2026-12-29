import {
  useInfiniteQuery,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import { ArrowRight, Loader2, Search } from "lucide-react";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams
} from "react-router-dom";

import { useAccount } from "wagmi";

import { Select, SelectItem } from "@/components/ui/select";
import { FilterBar } from "@/components/collection-filters/FilterBar";
import {
  canSortByPrice,
  PriceSortQuestion
} from "@/components/collection-filters/SaleFilters";
import {
  barFiltersForScope,
  type FilterState
} from "@/components/collection-filters/model";
import { usePhoneScreen } from "@/components/collection-filters/hooks/usePhoneScreen";
import { TcgFilterBar } from "@/components/collection-filters/TcgFilterBar";
import { QueryError, TokenGridSkeleton } from "@/components/QueryState";
import { TokenCard } from "@/components/TokenCard";
import { TradeReviewDialog } from "@/components/marketplace/TradeReviewDialog";
import { useTradingConsent } from "@/components/marketplace/TradingConsentProvider";
import { CatalogCardMarket } from "@/components/marketplace/CatalogCardMarket";
import { collectionChainDetails as chainDetails } from "@/data/chains";
import { environment } from "@/environment";
import { isSolanaAddress } from "@/lib/solanaIndexer";
import {
  collectionBrowserCacheVersion,
  collectionTokenKey,
  fetchCollectionFacets,
  fetchCollectionPage,
  type CollectionContinuation
} from "@/lib/collectionBrowser";
import { useMarketCatalog } from "@/hooks/marketplace/useMarketCatalog";
import { useMarketplace } from "@/hooks/marketplace/useMarketplace";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  usePageMetadata
} from "@/hooks/usePageMetadata";
import { trackAnalyticsEvent } from "@/lib/analytics/index";
import {
  clearCollectionFilters,
  clearMarketFilters,
  collectionFiltersKey,
  countCollectionFilters,
  hasMarketFilters,
  isPriceSort,
  parseCollectionFilters,
  priceCurrencyForFilters,
  serializeCollectionFilters,
  includesSolana,
  effectiveCollectionChains,
  toEvmCollectionFilters,
  type CollectionChain,
  type CollectionSort,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import type { MarketOrder } from "@/lib/marketplace/marketApi";
import { marketplaceAssetKey } from "@/lib/marketplace/registry";
import { formatInteger } from "@/lib/format";
import {
  IndexerError,
  isIndexedChain,
  isOwnerInput,
  type CategoricalTraitFacet
} from "@/lib/yunipalsIndexer";

import { boosterAddresses } from "@/lib/boosters";
import {
  CollectionEmptyState,
  emptyStateButtonClass
} from "@/components/CollectionEmptyState";
import { CollectionEditionNav } from "@/components/CollectionEditionNav";
import { TabsDivider } from "@/components/ui/segmented-tabs";
import { parseTcgCollectionFilters } from "@/lib/tcgCollectionFilters";
import { CollectionPackCard } from "@/components/CollectionPackCard";
import { CollectionDailyPulls } from "@/components/CollectionDailyPulls";
import { CollectionPackPagination } from "@/components/CollectionPackPagination";
import { useBoosterCollectionCards } from "@/hooks/useBoosterCollectionCards";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  collectionDefinitions,
  collectionEditionChains,
  collectionEdition,
  collectionMigrationNotice,
  collectorHref,
  matchesOriginalEdition,
  collectionViewQuery,
  editionAddress,
  isPageWrittenAddress,
  pageWrittenAddress,
  readSavedCollectionFilters,
  resolveCollectionQuery,
  saveCollectionFilters,
  type CollectionEdition
} from "@/lib/collectionEdition";
import {
  collectionAddress,
  collectionQueryFromAddress,
  collectionViewFromPath
} from "@/lib/collectionAddress";
import {
  collectionGridIdentity,
  mergeCollectionGrid,
  packGridFilters,
  tcgCollectionFacets
} from "@/lib/boosterCollectionGrid";

import { CollectionTabs } from "./CollectionTabs";
import { TokenDetail } from "./token/TokenDetail";
import { IslandDetail } from "./islands/IslandDetail";
import { IslandsExplorer } from "./islands/IslandsExplorer";

/** Each sort, with a short name for the button on a phone. */
const SORT_OPTIONS: Array<{
  value: CollectionSort;
  label: string;
  short: string;
}> = [
  {
    value: "rarity-capped-desc",
    label: "Rarity: high to low",
    short: "Rarest"
  },
  {
    value: "rarity-capped-asc",
    label: "Rarity: low to high",
    short: "Most common"
  },
  {
    value: "rarity-desc",
    label: "Raw rarity: high to low",
    short: "Raw: rarest"
  },
  {
    value: "rarity-asc",
    label: "Raw rarity: low to high",
    short: "Raw: common"
  },
  { value: "token-id-asc", label: "Token ID: low to high", short: "Lowest ID" },
  {
    value: "token-id-desc",
    label: "Token ID: high to low",
    short: "Highest ID"
  },
  { value: "price-asc", label: "Price: low to high", short: "Cheapest" },
  { value: "price-desc", label: "Price: high to low", short: "Priciest" }
];

function sortLabel(option: (typeof SORT_OPTIONS)[number]) {
  return environment.exomonEnabled && option.value.startsWith("token-id-")
    ? `Token ID / mint: ${option.value.endsWith("desc") ? "descending" : "ascending"}`
    : option.label;
}

type CollectionPresentation = {
  eyebrow: string;
  title: string;
  description: string;
  pageTitle: string;
  pageDescription: string;
  backgroundClassName: string;
  accentClassName: string;
};

const COLLECTION_PRESENTATION: Record<
  CollectionChain | "all",
  CollectionPresentation
> = {
  all: {
    eyebrow: `Ethereum + Base + Polygon + BNB Chain${environment.exomonEnabled ? " + Solana" : ""}`,
    title: "Yunipals across chains.",
    description: `Explore active Yunipals${environment.exomonEnabled ? " and Exomon" : ""} across chains, combine traits to discover rare sets, or search a token and collector. Burned NFTs are excluded.`,
    pageTitle: DEFAULT_TITLE,
    pageDescription: DEFAULT_DESCRIPTION,
    backgroundClassName:
      "bg-gradient-to-br from-lavender/45 via-white to-sky/45",
    accentClassName: "text-grape"
  },
  solana: {
    eyebrow: "Solana · Exomon",
    title: "Exomon on Solana.",
    description:
      "Explore active Exomon, compare rarity and traits, and find their current collectors. Ownership reflects the latest completed index scan.",
    pageTitle: "Exomon on Solana — Yunipals",
    pageDescription:
      "Browse active Exomon on Solana alongside the Yunipals collection.",
    backgroundClassName:
      "bg-gradient-to-br from-sky/45 via-white to-lavender/45",
    accentClassName: "text-grape"
  },
  ethereum: {
    eyebrow: "Ethereum OG",
    title: "The original collection.",
    description:
      "Explore active Ethereum OG Yunipals, combine traits to discover rare sets, or search a token and collector. Burned NFTs are excluded.",
    pageTitle: "Ethereum OG Collection — Yunipals",
    pageDescription:
      "Browse active Yunipals OG NFTs on Ethereum, inspect traits, and find collections by wallet.",
    backgroundClassName: "bg-panel-ethereum",
    accentClassName: "text-ethereum"
  },
  base: {
    eyebrow: "Base collection",
    title: "Together on Base.",
    description:
      "Explore the Yunipals brought together on Base, combine traits to discover rare sets, or search a token and collector.",
    pageTitle: "Base Collection — Yunipals",
    pageDescription:
      "Browse active Yunipals on Base, inspect traits, and find collections by wallet.",
    backgroundClassName: "bg-panel-base",
    accentClassName: "text-basechain"
  },
  polygon: {
    eyebrow: "Polygon OG",
    title: "The multichain era.",
    description:
      "Explore active Polygon OG Yunipals, combine traits to discover rare sets, or search a token and collector. Burned NFTs are excluded.",
    pageTitle: "Polygon OG Collection — Yunipals",
    pageDescription:
      "Browse active Yunipals OG NFTs on Polygon, inspect traits, and find collections by wallet.",
    backgroundClassName: "bg-panel-polygon",
    accentClassName: "text-polygon"
  },
  bnb: {
    eyebrow: "BNB Chain OG",
    title: "A vast Yuni world.",
    description:
      "Explore active BNB Chain OG Yunipals, combine traits to discover rare sets, or search a token and collector. Burned NFTs are excluded.",
    pageTitle: "BNB Chain OG Collection — Yunipals",
    pageDescription:
      "Browse active Yunipals OG NFTs on BNB Chain, inspect traits, and find collections by wallet.",
    backgroundClassName: "bg-panel-bnb",
    accentClassName: "text-bnbchain"
  }
};

function CollectionExplorer() {
  const { requestTradingConsent } = useTradingConsent();
  const navigate = useNavigate();
  // The view lives in the address (/collection/tcg) and the filters in its
  // query. The page works with one query, so the two are read together and
  // written back through collectionAddress.
  const { pathname, search, state: locationState } = useLocation();
  const searchParams = useMemo(
    () => collectionQueryFromAddress(pathname, search),
    [pathname, search]
  );
  // Addresses the page writes itself are marked, so clearing the last
  // filter is not mistaken for arriving with none.
  const setSearchParams = useCallback(
    (query: URLSearchParams | string, options?: { replace?: boolean }) =>
      navigate(collectionAddress(query), {
        ...options,
        state: pageWrittenAddress
      }),
    [navigate]
  );
  const writtenHere = isPageWrittenAddress(locationState);
  const pathView = collectionViewFromPath(pathname);
  // Arriving with no filters in the address reopens the view as it was
  // last left.
  const savedFilters = useMemo(() => {
    if (
      search ||
      writtenHere ||
      (pathView !== "og" && pathView !== "airdrop" && pathView !== "tcg")
    )
      return null;
    const saved = readSavedCollectionFilters(pathView);
    return saved && collectionEdition(new URLSearchParams(saved)) === pathView
      ? saved
      : null;
  }, [search, writtenHere, pathView]);
  const editionFilters = useRef<Partial<Record<CollectionEdition, string>>>({});
  const collectionQuery = useMemo(
    () =>
      resolveCollectionQuery(
        savedFilters ? new URLSearchParams() : searchParams,
        savedFilters
      ),
    [searchParams, savedFilters]
  );
  const edition = collectionEdition(collectionQuery);
  const definition = collectionDefinitions[edition];
  const editionChains = collectionEditionChains(edition);
  // A price sort waiting for its currency, asked over the cards.
  const [priceSort, setPriceSort] = useState<CollectionSort | null>(null);
  const isTcg = edition === "tcg";
  const [migrationNotice] = useState(() =>
    collectionMigrationNotice(searchParams)
  );
  const filters = useMemo(
    () =>
      isTcg
        ? parseTcgCollectionFilters(collectionQuery)
        : parseCollectionFilters(collectionQuery),
    [collectionQuery, isTcg]
  );
  const canonicalQuery = serializeCollectionFilters(filters);
  canonicalQuery.set("edition", edition);
  const canonicalSearch = collectionViewQuery(canonicalQuery).toString();
  useEffect(() => {
    editionFilters.current[edition] = canonicalSearch;
    saveCollectionFilters(canonicalSearch);
    // Compare addresses, not queries: the same view and filters can be
    // written in a different order.
    if (collectionAddress(canonicalSearch) !== `${pathname}${search}`)
      setSearchParams(canonicalSearch, { replace: true });
  }, [canonicalSearch, edition, pathname, search, setSearchParams]);
  const filtersKey = collectionFiltersKey(filters);
  const visibleChains = useMemo(
    () => effectiveCollectionChains(filters),
    [filters]
  );
  const barFilters = barFiltersForScope(filters, editionChains);
  const activeFilterCount = countCollectionFilters(barFilters);
  const selectedChain =
    visibleChains.length === 1 ? visibleChains[0] : undefined;
  const presentation = useMemo<CollectionPresentation>(() => {
    if (!visibleChains.includes("solana"))
      return {
        ...COLLECTION_PRESENTATION[edition === "airdrop" ? "base" : "all"],
        eyebrow: definition.label,
        title: definition.label,
        description: definition.description,
        pageTitle: `${definition.label} — Yunipals`,
        pageDescription: definition.description
      };
    if (visibleChains.length <= 1) {
      return COLLECTION_PRESENTATION[visibleChains[0] ?? "all"];
    }

    const labels = visibleChains.map((chain) => chainDetails[chain].label);
    const labelList = labels.join(", ");
    return {
      ...COLLECTION_PRESENTATION.all,
      eyebrow: labels.join(" + "),
      title: "Yunipals across selected chains.",
      description: `Explore active Yunipals across ${labelList}, combine traits to discover rare sets, or search a collector. Burned NFTs are excluded.`,
      pageTitle: `${labels.join(", ")} Collection — Yunipals`,
      pageDescription: `Browse active Yunipals across ${labelList}, inspect traits, and find collections by wallet.`
    };
  }, [visibleChains, edition, definition]);
  const [lookup, setLookup] = useState("");
  // A phone shows a shorter hint so it isn't cut off.
  const wideSearch = useMediaQuery("(min-width: 640px)");
  const [lookupError, setLookupError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const { address } = useAccount();
  const queries = useQueryClient();
  const { capabilities } = useMarketplace(null);
  const withSolana = !isTcg && includesSolana(filters);
  const catalog = useMarketCatalog(
    toEvmCollectionFilters(filters),
    !isTcg && !withSolana && visibleChains.length > 0
  );
  const marketFiltered = hasMarketFilters(filters);
  const useLegacy =
    visibleChains.length === 0 ||
    withSolana ||
    (!marketFiltered &&
      !catalog.validationError &&
      (!catalog.configured || (catalog.query.isError && !catalog.query.data)));
  const [selectedTrade, setSelectedTrade] = useState<{
    order: MarketOrder;
    name: string;
    trigger: HTMLElement;
  } | null>(null);
  useEffect(() => setSelectedTrade(null), [address, filtersKey]);

  const setFilters = useCallback(
    (nextFilters: CollectionFilters) => {
      trackAnalyticsEvent("Collection Filter Applied", {
        collection: "yunipals",
        filter: nextFilters.sort !== filters.sort ? "sort" : "filters"
      });
      setSelectedTrade(null);
      const next = serializeCollectionFilters(nextFilters);
      next.set("edition", edition);
      setSearchParams(collectionViewQuery(next), { replace: true });
    },
    [setSearchParams, filters, edition]
  );
  const editionHref = (nextEdition: CollectionEdition) =>
    `${editionAddress(nextEdition, editionFilters.current[nextEdition])}#collection`;

  usePageMetadata(presentation.pageTitle, presentation.pageDescription);

  const facetsQuery = useQuery({
    enabled: !isTcg,
    queryKey: [
      "collection",
      collectionBrowserCacheVersion,
      "trait-facets",
      visibleChains
    ],
    queryFn: ({ signal }) =>
      fetchCollectionFacets(visibleChains, signal, visibleChains.length === 0),
    staleTime: 60_000
  });
  const legacyTokensQuery = useInfiniteQuery({
    enabled:
      !isTcg && useLegacy && (!marketFiltered || visibleChains.length === 0),
    queryKey: [
      "collection",
      collectionBrowserCacheVersion,
      "tokens",
      filtersKey
    ],
    queryFn: ({ pageParam, signal }) =>
      fetchCollectionPage(filters, pageParam, signal),
    initialPageParam: undefined as CollectionContinuation | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 60_000,
    retry: (count, error) =>
      !(error instanceof IndexerError && error.status < 500) && count < 1
  });

  const catalogItems = useMemo(
    () => catalog.query.data?.pages.flatMap((page) => page.items) ?? [],
    [catalog.query.data]
  );
  const marketByAsset = useMemo(
    () =>
      new Map(
        catalogItems.map((item) => [
          marketplaceAssetKey(item.token),
          item.market
        ])
      ),
    [catalogItems]
  );
  const tokens = useMemo(() => {
    if (isTcg) return [];
    const seen = new Set<string>();
    const rows = useLegacy
      ? (legacyTokensQuery.data?.pages.flatMap((page) => page.items) ?? [])
      : catalogItems.map((item) => item.token);
    return rows.filter((token) => {
      if (token.chain !== "solana" && !matchesOriginalEdition(token, edition))
        return false;
      const identity = collectionTokenKey(token);
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    });
  }, [isTcg, useLegacy, legacyTokensQuery.data, catalogItems, edition]);
  const packFilters = useMemo(() => packGridFilters(filters), [filters]);
  const packCards = useBoosterCollectionCards(packFilters, undefined, isTcg);
  const gridItems = useMemo(
    () => mergeCollectionGrid(tokens, packCards.items),
    [tokens, packCards.items]
  );
  const tokensQuery = useLegacy ? legacyTokensQuery : catalog.query;
  const tcgTotal = packCards.query.data?.pages[0]?.total;
  const totalMatches = !isTcg ? tokensQuery.data?.pages[0]?.total : undefined;
  const catalogPage =
    !isTcg && !useLegacy ? catalog.query.data?.pages[0] : undefined;
  const incompleteEmptyResults =
    !isTcg &&
    marketFiltered &&
    catalogPage !== undefined &&
    catalogPage.listingCompleteness !== "complete" &&
    tokens.length === 0;
  const catalogError = isTcg
    ? null
    : (withSolana && marketFiltered
        ? "Select an EVM chain to use sale and price filters. Exomon browsing is read-only."
        : null) ||
      catalog.validationError ||
      (marketFiltered && !catalog.configured
        ? "Sale and price filters are not available yet. Clear those filters to browse the collection."
        : null);
  const gridLoading = isTcg
    ? packCards.enabled && packCards.query.isPending
    : tokensQuery.isLoading;
  const gridError = isTcg
    ? packCards.enabled && packCards.query.isError
    : tokensQuery.isError;
  const visibleFacets = isTcg ? tcgCollectionFacets : facetsQuery.data;
  const marketEnabled = !isTcg && (catalog.configured || marketFiltered);
  // The bar treats no chain picked as every chain of the edition; the page
  // keeps them listed, so both read and write through this state.
  const setBarFilters = useCallback(
    (next: CollectionFilters) =>
      setFilters(
        next.chains.length ? next : { ...next, chains: [...editionChains] }
      ),
    [setFilters, editionChains]
  );
  const barFacets = useMemo(
    () =>
      visibleFacets?.items.filter(
        (facet): facet is CategoricalTraitFacet => facet.kind === "categorical"
      ),
    [visibleFacets]
  );
  const barState: FilterState = {
    filters: barFilters,
    setFilters: setBarFilters,
    facets: barFacets,
    chains: editionChains,
    metadata: isTcg ? undefined : facetsQuery.data?.metadata,
    market: marketEnabled
  };
  function refreshCatalog() {
    setSelectedTrade(null);
    if (isTcg) {
      if (packCards.enabled) void packCards.query.refetch();
      return;
    }
    void queries.resetQueries({ queryKey: catalog.queryKey, exact: true });
    if (useLegacy)
      void queries.resetQueries({
        queryKey: [
          "collection",
          collectionBrowserCacheVersion,
          "tokens",
          filtersKey
        ],
        exact: true
      });
    void capabilities.refetch();
    if (packCards.enabled) void packCards.query.refetch();
  }

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = lookup.trim();
    if (environment.exomonEnabled && isSolanaAddress(value)) {
      setLookupError("");
      trackAnalyticsEvent("Collection Search Submitted", {
        collection: "exomon",
        search_type: "token",
        outcome: "valid"
      });
      navigate(`/collection/solana/${value}`);
      return;
    }
    if (/^\d+$/.test(value)) {
      if (selectedChain === "solana") {
        trackAnalyticsEvent("Collection Search Submitted", {
          collection: "exomon",
          search_type: "invalid",
          outcome: "invalid"
        });
        setLookupError(
          "Enter the Solana mint address. Use Find collector to search a wallet."
        );
        return;
      }
      if (!selectedChain) {
        trackAnalyticsEvent("Collection Search Submitted", {
          collection: "yunipals",
          search_type: "token",
          outcome: "chain-required"
        });
        setLookupError(
          "Choose exactly one chain before looking up a token ID."
        );
        return;
      }
      setLookupError("");
      trackAnalyticsEvent("Collection Search Submitted", {
        collection: "yunipals",
        search_type: "token",
        outcome: "valid"
      });
      if (isTcg) {
        const deployment = boosterAddresses();
        if (deployment) navigate(`/monsters/${deployment.monsters}/${value}`);
        else setLookupError("TCG cards are not available in this deployment.");
      } else navigate(`/collection/${selectedChain}/${value}`);
      return;
    }
    if (isOwnerInput(value)) {
      trackAnalyticsEvent("Collection Search Submitted", {
        collection: "yunipals",
        search_type: "collector",
        outcome: "valid"
      });
      setLookupError("");
      navigate(collectorHref(value, edition));
      return;
    }
    trackAnalyticsEvent("Collection Search Submitted", {
      collection: selectedChain === "solana" ? "exomon" : "yunipals",
      search_type: "invalid",
      outcome: "invalid"
    });
    setLookupError(
      environment.exomonEnabled
        ? "Enter a token ID, Solana mint address, EVM wallet, or ENS name."
        : "Enter a numeric token ID, wallet address, or ENS name."
    );
  }

  // A sale filter left Solana out; clearing it brings Solana back.
  const solanaLeftOut =
    !isTcg &&
    marketFiltered &&
    !withSolana &&
    Boolean(filters.marketReturnChains?.includes("solana"));
  const collectionStatus = (
    <p className="text-sm font-medium text-muted" aria-live="polite">
      {isTcg
        ? gridLoading
          ? "Loading TCG cards…"
          : gridError
            ? "TCG cards temporarily unavailable"
            : tcgTotal !== undefined
              ? `${formatInteger(tcgTotal)} TCG card${tcgTotal === "1" ? "" : "s"} available · ${formatInteger(gridItems.length)} ${activeFilterCount > 0 ? `matching card${gridItems.length === 1 ? "" : "s"} loaded` : "loaded"}`
              : `${formatInteger(gridItems.length)} TCG card${gridItems.length === 1 ? "" : "s"}${packCards.query.hasNextPage ? " loaded" : ""}`
        : incompleteEmptyResults
          ? "Listings temporarily unavailable"
          : catalogError
            ? "Results paused"
            : totalMatches !== undefined
              ? `${formatInteger(totalMatches)} ${selectedChain === "solana" ? "Exomon" : "OG Yunipals"}`
              : "Loading collection…"}
      {catalogPage &&
        !incompleteEmptyResults &&
        filters.sale === "listed" &&
        ` · ${formatInteger(catalogPage.verifiedListedTotal)} ${catalogPage.listingCompleteness === "complete" ? "for sale" : "verified listings"}`}
      {!isTcg &&
        gridItems.length > 0 &&
        ` · ${formatInteger(gridItems.length)} loaded`}
      {/* Said here, not on a line of its own that would move the cards. */}
      {solanaLeftOut && " · Solana has no listings"}
    </p>
  );
  // A phone's bar fits the filters, sale and sort on one line with the
  // sort's short name; its menu keeps the full names.
  const phoneScreen = usePhoneScreen();
  const sortControl = (
    <>
      <label htmlFor="collection-sort" className="sr-only">
        Sort collection
      </label>
      <Select
        id="collection-sort"
        value={filters.sort}
        onValueChange={(value) => {
          const sort = value as CollectionSort;
          setPriceSort(null);
          // Over several chains, a price sort asks which currency first.
          if (isPriceSort(sort) && !canSortByPrice(barState)) {
            setPriceSort(sort);
            return;
          }
          setFilters({
            ...filters,
            sort,
            ...(isPriceSort(sort)
              ? {
                  sale: "listed",
                  currency: priceCurrencyForFilters(filters)
                }
              : {})
          });
        }}
        display={
          phoneScreen
            ? SORT_OPTIONS.find((option) => option.value === filters.sort)
                ?.short
            : undefined
        }
        className="h-9 gap-1.5 rounded-full border border-line bg-white px-3 py-0 text-[13px] font-bold text-ink outline-none focus-visible:ring-2 focus-visible:ring-ethereum sm:gap-3 sm:px-4"
      >
        {SORT_OPTIONS.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            disabled={isPriceSort(option.value) && !catalog.configured}
          >
            {sortLabel(option)}
          </SelectItem>
        ))}
      </Select>
    </>
  );
  const collectionResults = (
    <div className="min-w-0">
      {!isTcg &&
        catalog.configured &&
        !withSolana &&
        !incompleteEmptyResults &&
        (useLegacy ||
          !catalogPage ||
          catalogPage.listingCompleteness !== "complete") && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {useLegacy
                ? "Prices are unavailable. Showing collection details only."
                : catalogPage?.listingCompleteness === "partial"
                  ? "Some listings are temporarily unavailable. Please try again shortly."
                  : catalogPage?.listingCompleteness === "unavailable"
                    ? "Prices are temporarily unavailable. Collection details remain available."
                    : "Checking purchase availability…"}
            </span>
            {(useLegacy || catalogPage) && (
              <button
                type="button"
                onClick={refreshCatalog}
                className="rounded-full border border-line px-3 py-2 font-bold text-ink focus-visible:ring-2 focus-visible:ring-ethereum"
              >
                Try again
              </button>
            )}
          </div>
        )}
      {gridItems.length > 0 && (catalogError || gridError) && (
        <p role="alert" className="mb-4 text-sm text-muted">
          {catalogError ??
            (isTcg
              ? "Some TCG cards could not be refreshed."
              : "Some original collection results could not be loaded.")}
        </p>
      )}
      {catalogError && gridItems.length === 0 ? (
        <div
          role="alert"
          className="rounded-card border border-line bg-white p-6 text-sm"
        >
          <p>{catalogError}</p>
          <button
            type="button"
            onClick={() => setFilters(clearMarketFilters(filters))}
            className="mt-4 rounded-full border border-line px-4 py-2 font-bold focus-visible:ring-2 focus-visible:ring-ethereum"
          >
            Clear sale and price filters
          </button>
        </div>
      ) : gridLoading && gridItems.length === 0 ? (
        <TokenGridSkeleton
          count={12}
          variant={isTcg ? undefined : "token"}
          className="lg:grid-cols-4"
        />
      ) : gridError && gridItems.length === 0 ? (
        <div role="alert" className="space-y-3">
          {marketFiltered && (
            <p className="text-sm text-muted">
              Sale and price results are unavailable. Your filters are still
              applied.
            </p>
          )}
          <QueryError onRetry={refreshCatalog} />
        </div>
      ) : gridItems.length === 0 ? (
        <CollectionEmptyState
          edition={edition}
          title={
            isTcg && !packCards.enabled
              ? "TCG Collection unavailable"
              : incompleteEmptyResults
                ? "Listings are temporarily unavailable."
                : isTcg && packCards.query.hasNextPage
                  ? "No matches in the loaded cards yet."
                  : "No Yunipals match these filters"
          }
          description={
            isTcg && !packCards.enabled
              ? "TCG cards are not available here yet. Please try again later."
              : incompleteEmptyResults
                ? "Please try again shortly. Your filters are still applied."
                : isTcg
                  ? "Remove a trait filter or load more cards to continue exploring."
                  : "Try removing a filter."
          }
          action={
            <button
              type="button"
              onClick={
                incompleteEmptyResults
                  ? refreshCatalog
                  : () => setFilters(clearCollectionFilters(filters))
              }
              className={emptyStateButtonClass}
            >
              {incompleteEmptyResults ? "Try again" : "Clear filters"}
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {gridItems.map((item, index) =>
            item.kind === "pack" ? (
              <CollectionPackCard
                key={collectionGridIdentity(item)}
                monster={item.monster}
                eager={index < 4}
              />
            ) : (
              (() => {
                const token = item.token;
                return (
                  <TokenCard
                    key={collectionGridIdentity(item)}
                    token={token}
                    eager={index < 6}
                    market={
                      token.chain === "solana" ? (
                        <p>Price unavailable</p>
                      ) : (
                        catalog.configured &&
                        !withSolana && (
                          <CatalogCardMarket
                            market={
                              useLegacy
                                ? { status: "unknown", listings: [] }
                                : (marketByAsset.get(
                                    marketplaceAssetKey(token)
                                  ) ?? {
                                    status: "unknown",
                                    listings: []
                                  })
                            }
                            account={address}
                            canBuy={
                              Boolean(
                                capabilities.data?.[token.chain]?.read &&
                                capabilities.data?.[token.chain]?.buy
                              ) && !capabilities.isError
                            }
                            onBuy={(order, trigger) =>
                              requestTradingConsent(() =>
                                setSelectedTrade({
                                  order,
                                  trigger,
                                  name: token.name || "Yunipal"
                                })
                              )
                            }
                          />
                        )
                      )
                    }
                  />
                );
              })()
            )
          )}
        </div>
      )}

      <CollectionPackPagination cards={packCards} />

      {!isTcg &&
        !useLegacy &&
        catalog.query.isRefetchError &&
        tokens.length > 0 && (
          <p role="alert" className="mt-5 text-sm text-muted">
            Prices could not be refreshed. The displayed results are from the
            last successful check.
          </p>
        )}
      {!isTcg && tokensQuery.isFetchNextPageError && (
        <div
          role="alert"
          className="mt-5 rounded-card border border-line p-4 text-sm"
        >
          <p>
            The next page could not be loaded. Existing results are still shown.
          </p>
          <button
            type="button"
            onClick={refreshCatalog}
            className="mt-3 rounded-full border border-line px-4 py-2 font-bold focus-visible:ring-2 focus-visible:ring-ethereum"
          >
            Refresh collection
          </button>
        </div>
      )}
      {!isTcg && !catalogError && tokensQuery.hasNextPage && (
        <div className="mt-9 text-center">
          <button
            type="button"
            disabled={tokensQuery.isFetchingNextPage}
            onClick={() => void tokensQuery.fetchNextPage()}
            className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-bold text-white shadow-cta transition hover:-translate-y-0.5 hover:opacity-90 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4"
          >
            {tokensQuery.isFetchingNextPage ? (
              <Loader2 aria-hidden="true" className="animate-spin" size={16} />
            ) : (
              <ArrowRight aria-hidden="true" size={16} />
            )}
            {tokensQuery.isFetchingNextPage
              ? "Loading…"
              : selectedChain === "solana"
                ? "Load more Exomon"
                : "Load more Yunipals"}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <main className="min-h-[70vh]">
      <h1 id="top" className="sr-only">
        {presentation.title}
      </h1>
      <section
        id="collection"
        className="scroll-mt-24 px-4 pb-12 pt-5 sm:pb-16 sm:pt-6"
      >
        <div className="mx-auto max-w-6xl">
          {migrationNotice && (
            <p role="status" className="mb-4 text-sm text-muted">
              {migrationNotice}
            </p>
          )}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <CollectionEditionNav
              edition={edition}
              href={editionHref}
              className="lg:shrink-0"
            />
            <form
              onSubmit={submitLookup}
              className="w-full min-w-0 lg:max-w-md"
            >
              <label htmlFor="collection-lookup" className="sr-only">
                {environment.exomonEnabled
                  ? "Token ID, Solana mint, wallet, or ENS name"
                  : "Token ID, wallet, or ENS name"}
              </label>
              <div className="flex rounded-full border border-ethereum/20 bg-white p-1.5 shadow-card">
                <Search
                  aria-hidden="true"
                  className="ml-2 self-center text-muted"
                  size={17}
                />
                <input
                  id="collection-lookup"
                  value={lookup}
                  onChange={(event) => {
                    setLookup(event.target.value);
                    setLookupError("");
                  }}
                  placeholder={
                    environment.exomonEnabled
                      ? wideSearch
                        ? "Token ID, mint address, or name.eth"
                        : "ID, mint or name.eth"
                      : "2000, 0x…, or name.eth"
                  }
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-semibold outline-none placeholder:text-muted/65"
                  aria-invalid={Boolean(lookupError)}
                />
                <button className="rounded-full bg-ink px-5 py-2 text-sm font-bold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2">
                  Find
                </button>
              </div>
              {lookupError && (
                <p
                  className="mt-2 text-xs font-semibold text-red-600"
                  role="alert"
                >
                  {lookupError}
                </p>
              )}
            </form>
          </div>
          <TabsDivider />
          <h2 ref={heading} tabIndex={-1} className="sr-only">
            {isTcg
              ? "Yunipals TCG collection"
              : selectedChain === "solana"
                ? "Exomon collection"
                : definition.label}
          </h2>
          {!isTcg && facetsQuery.isError && (
            <p role="alert" className="mb-4 text-sm text-muted">
              Trait filters could not be loaded.{" "}
              <button
                type="button"
                onClick={() => void facetsQuery.refetch()}
                className="font-bold text-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ethereum"
              >
                Try again
              </button>
            </p>
          )}
          {isTcg ? (
            <TcgFilterBar
              state={barState}
              actions={
                environment.boostersEnabled ? (
                  <CollectionDailyPulls />
                ) : undefined
              }
              summary={collectionStatus}
              results={collectionResults}
            />
          ) : (
            <FilterBar
              state={barState}
              sort={sortControl}
              summary={collectionStatus}
              results={
                <>
                  {priceSort && (
                    <PriceSortQuestion
                      state={barState}
                      sort={priceSort}
                      onDone={() => setPriceSort(null)}
                    />
                  )}
                  {collectionResults}
                </>
              }
            />
          )}
        </div>
      </section>

      {selectedTrade && (
        <TradeReviewDialog
          order={selectedTrade.order}
          name={selectedTrade.name}
          returnFocus={selectedTrade.trigger}
          fallbackFocus={heading}
          onClose={() => setSelectedTrade(null)}
        />
      )}
    </main>
  );
}

export function CollectionPage() {
  const { chain, tokenId } = useParams();
  const { pathname, search, hash } = useLocation();

  if (chain === "base-islands" && tokenId) {
    return (
      <Navigate
        to={`/collection/base-islands-v2/${tokenId}${search}${hash}`}
        replace
      />
    );
  }

  // Old links chose Islands in the query; Islands have their own address now.
  if (
    !tokenId &&
    collectionViewFromPath(pathname) !== "islands" &&
    new URLSearchParams(search).get("collection") === "islands"
  )
    return <Navigate to={`${collectionAddress(search)}${hash}`} replace />;

  const islandsSelected =
    chain === "ethereum-islands" ||
    chain === "base-islands-v2" ||
    (!tokenId && collectionViewFromPath(pathname) === "islands");

  if (islandsSelected) {
    return (
      <>
        {tokenId ? (
          <>
            <CollectionTabs />
            <IslandDetail
              tokenId={tokenId}
              collectionId={
                chain === "base-islands-v2"
                  ? "base-islands-v2"
                  : "ethereum-islands"
              }
            />
          </>
        ) : (
          <IslandsExplorer />
        )}
      </>
    );
  }
  if (!tokenId) {
    return <CollectionExplorer />;
  }
  if (!chain) {
    return (
      <Navigate
        to={`/collection/ethereum/${tokenId}${search}${hash}`}
        replace
      />
    );
  }
  if (!isIndexedChain(chain)) return <Navigate to="/collection" replace />;

  return <TokenDetail chain={chain} tokenId={tokenId} />;
}
