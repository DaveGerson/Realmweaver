
import React, { useEffect, useRef, useCallback, useState, useMemo, useId } from 'react';
import * as d3 from 'd3';
import type { Campaign } from '../../types/index';
import { EntityType, GraphNode, GraphLink } from '../../types/index';
import { twMerge } from 'tailwind-merge';
import { ENTITY_TYPE_CONFIG, type EntityTypeKey } from '@/utils/entityUtils';
import { graphLinks, worldEdges } from '@/utils/worldGraph';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';

interface RelationshipGraphProps {
  campaign: Campaign;
  onNodeSelect: (type: string, id: string) => void;
}

// D3 draws on a canvas Tailwind can't reach, so the Ink & Gold palette is
// spelled out in hex here — and only here. Keep to these values.
const INK_BG = '#0e0e13';      // graph backdrop (≈ slate-950)
const LINK = '#51515c';        // edges (slate-600)
const HAIRLINE = '#35363f';    // an "off" filter swatch (slate-700)
const MUTED_TEXT = '#a2a2ad';  // edge labels (slate-400)
const LABEL_TEXT = '#dfdfe5';  // node labels (slate-200)
const GOLD = '#efc05b';        // focus ring (amber-400)
const LABEL_FONT = "'Geist Variable', ui-sans-serif, system-ui, sans-serif"; // the app's sans

// ENTITY_TYPE_CONFIG colour names → the Tailwind 400 shade in hex (v4 palette,
// sRGB), so a node matches its entity's accent everywhere else in the app.
const TAILWIND_COLOR_TO_HEX: Record<string, string> = {
  amber:   '#efc05b', // the retuned gold (index.css amber-400)
  emerald: '#00d492',
  violet:  '#a684ff',
  sky:     '#00bcff',
  orange:  '#ff8904',
  cyan:    '#00d3f2',
  rose:    '#ff637e',
  teal:    '#00d5be',
  yellow:  '#fdc700',
  slate:   '#a2a2ad', // the retuned ink neutral (index.css slate-400)
  blue:    '#51a2ff',
  fuchsia: '#ed6aff',
};

/**
 * Below `md` the filter panel starts collapsed so it doesn't cover a third of
 * the graph. Without `matchMedia` (jsdom) it starts open, as it always did.
 */
function startsNarrow(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(min-width: 768px)').matches;
}

const ALL_FILTERS_ON: Partial<Record<EntityType, boolean>> = {
  [EntityType.NPC]: true,
  [EntityType.FACTION]: true,
  [EntityType.LOCATION]: true,
  [EntityType.ADVENTURE]: true,
  [EntityType.SCENE]: true,
  [EntityType.ARTICLE]: true,
  [EntityType.ITEM]: true,
};

// EntityType enum values (uppercase) mapped to ENTITY_TYPE_CONFIG keys (lowercase).
const ENTITY_TYPE_TO_CONFIG_KEY: Record<string, EntityTypeKey> = {
  [EntityType.NPC]:       'npc',
  [EntityType.LOCATION]:  'location',
  [EntityType.FACTION]:   'faction',
  [EntityType.ITEM]:      'item',
  [EntityType.ADVENTURE]: 'adventure',
  [EntityType.SCENE]:     'scene',
  [EntityType.ARTICLE]:   'article',
};

// Derive TYPE_COLORS from ENTITY_TYPE_CONFIG so they stay in sync automatically.
const TYPE_COLORS: Record<string, string> = Object.fromEntries(
  Object.entries(ENTITY_TYPE_TO_CONFIG_KEY).map(([entityTypeKey, configKey]) => {
    const config = ENTITY_TYPE_CONFIG[configKey];
    const hex = config ? (TAILWIND_COLOR_TO_HEX[config.color] ?? MUTED_TEXT) : MUTED_TEXT;
    return [entityTypeKey, hex];
  })
);

export const RelationshipGraph: React.FC<RelationshipGraphProps> = ({ campaign, onNodeSelect }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  // Store node positions so they survive filter toggles
  const nodePositionCacheRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  const [filters, setFilters] = useState<Partial<Record<EntityType, boolean>>>({
      [EntityType.NPC]: true,
      [EntityType.FACTION]: true,
      [EntityType.LOCATION]: true,
      [EntityType.ADVENTURE]: true,
      [EntityType.SCENE]: true,
      [EntityType.ARTICLE]: true,
      [EntityType.ITEM]: false,
  });
  const [filtersOpen, setFiltersOpen] = useState(() => !startsNarrow());
  const filtersPanelId = useId();

  // Whether the campaign has anything the graph could ever draw — distinct
  // from "the current filters match nothing", which keeps the filters on
  // screen so the GM can turn them back on.
  const hasAnyEntities =
    campaign.npcs.length > 0 ||
    campaign.factions.length > 0 ||
    campaign.locations.length > 0 ||
    campaign.adventures.length > 0 ||
    campaign.articles.length > 0 ||
    (campaign.items?.length ?? 0) > 0;

  // The campaign's edges (utils/worldGraph.ts), once per campaign rather than per filter toggle.
  const edges = useMemo(() => worldEdges(campaign), [campaign]);

  const { nodes, links } = useMemo(() => {
      const nodes: GraphNode[] = [];

      if (filters[EntityType.FACTION]) {
          campaign.factions.forEach(f => nodes.push({ id: f.id, group: EntityType.FACTION, name: f.name }));
      }
      if (filters[EntityType.NPC]) {
          campaign.npcs.forEach(n => nodes.push({ id: n.id, group: EntityType.NPC, name: n.name }));
      }
      if (filters[EntityType.LOCATION]) {
          campaign.locations.forEach(l => nodes.push({ id: l.id, group: EntityType.LOCATION, name: l.name }));
      }
      // A scene shows only with its adventure.
      if (filters[EntityType.ADVENTURE]) {
          campaign.adventures.forEach(a => {
              nodes.push({ id: a.id, group: EntityType.ADVENTURE, name: a.title });
              if (filters[EntityType.SCENE]) {
                  a.scenes.forEach(s => nodes.push({ id: s.id, group: EntityType.SCENE, name: s.title }));
              }
          });
      }
      if (filters[EntityType.ARTICLE]) {
          campaign.articles.forEach(a => nodes.push({ id: a.id, group: EntityType.ARTICLE, name: a.title }));
      }
      if (filters[EntityType.ITEM]) {
          campaign.items.forEach(i => nodes.push({ id: i.id, group: EntityType.ITEM, name: i.name }));
      }

      // An edge is drawn when both its ends are, so a filter hides a record's
      // edges with it; then one link per pair of records ("leads" over "member-of").
      const shown = new Set(nodes.map(n => n.id));
      const links: GraphLink[] = graphLinks(edges.filter(e => shown.has(e.source) && shown.has(e.target)));

      return { nodes, links };
  }, [campaign, edges, filters]);


  const initializeGraph = useCallback(() => {
    if (!svgRef.current || !containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    // Clear previous
    d3.select(svgRef.current).selectAll("*").remove();

    const svg = d3.select(svgRef.current)
      .attr("viewBox", [0, 0, width, height])
      .attr("role", "application")
      .attr("aria-label", "Entity relationship graph")
      .style("max-width", "100%")
      .style("height", "100%")
      .style("background-color", INK_BG);

    const g = svg.append("g");

    // d3-zoom stores the current transform on the <svg> node itself, so it survives
    // the wipe above while the freshly appended <g> starts at identity. Re-apply it
    // or every filter toggle silently resets pan/zoom and desyncs the zoom behavior.
    g.attr("transform", d3.zoomTransform(svgRef.current).toString());

    const zoom = d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.1, 4])
        .on("zoom", (event) => {
            g.attr("transform", event.transform);
        });

    svg.call(zoom);
    zoomRef.current = zoom;

    // Create mutable copies for D3 to mutate.
    // Restore cached positions so filter toggles don't scatter the graph.
    const posCache = nodePositionCacheRef.current;
    const simulationNodes = nodes.map(n => {
      const cached = posCache.get(n.id);
      return cached
        ? { ...n, x: cached.x, y: cached.y, fx: undefined, fy: undefined }
        : { ...n };
    });
    const simulationLinks = links.map(l => ({...l}));

    // Use a lower alpha when any cached positions exist so the layout
    // settles gently rather than exploding from random positions.
    const hasCachedPositions = simulationNodes.some(n => n.x !== undefined);
    const startAlpha = hasCachedPositions ? 0.3 : 1;

    // A phone-width canvas gets a tighter, taller layout (shorter links, less
    // repulsion, a pull toward the vertical centre line) so the web fits the
    // screen instead of spilling its labels off both edges. Desktop is unchanged.
    const narrow = width < 640;
    // Nodes sit a little left of centre there: their labels run to the right.
    const centerX = narrow ? width * 0.4 : width / 2;
    const simulation = d3.forceSimulation<GraphNode>(simulationNodes)
      .force("link", d3.forceLink<GraphNode, GraphLink>(simulationLinks).id(d => d.id).distance(narrow ? 72 : 100))
      .force("charge", d3.forceManyBody().strength(narrow ? -260 : -300))
      .force("center", d3.forceCenter(centerX, height / 2))
      .force("collide", d3.forceCollide(narrow ? 28 : 30))
      .alpha(startAlpha);
    if (narrow) {
      // Squeeze sideways only; the charge is free to spread the web down the tall canvas.
      simulation.force("x", d3.forceX<GraphNode>(centerX).strength(0.22));
    }

    // Each link is a <g> containing a <line> and an optional <text> label
    const linkGroup = g.append("g")
      .selectAll<SVGGElement, GraphLink>("g")
      .data(simulationLinks)
      .join("g");

    linkGroup.append("title")
      .text((d: GraphLink) => d.label ?? '');

    const link = linkGroup.append("line")
      .attr("stroke", LINK)
      .attr("stroke-opacity", 0.6)
      .attr("stroke-width", 1.5);

    // Edge label text — subtle, small, in the app's sans
    const linkLabel = linkGroup.append("text")
      .text((d: GraphLink) => d.label ?? '')
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "middle")
      .attr("fill", MUTED_TEXT)
      .attr("fill-opacity", 0.8)
      .attr("font-size", "9px")
      .attr("font-family", LABEL_FONT)
      .style("pointer-events", "none")
      .style("user-select", "none")
      .attr("paint-order", "stroke")
      .attr("stroke", INK_BG) // matches the graph background
      .attr("stroke-width", "3px")
      .attr("stroke-linejoin", "round");

    const nodeGroup = g.append("g")
      .selectAll<SVGGElement, GraphNode>("g")
      .data(simulationNodes)
      .join("g")
      .attr("tabindex", 0)
      .attr("role", "button")
      .on("keydown", handleNodeKeyDown)
      .on("focus", handleNodeFocus)
      .on("blur", handleNodeBlur)
      .call(d3.drag<SVGGElement, GraphNode>()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended));

    // Accessible name for keyboard/AT users — mirrors the link groups' <title>.
    nodeGroup.append("title")
      .text((d: GraphNode) => d.name);

    // Invisible large hit area for touch-friendly interaction (44px diameter = r:22).
    // This circle captures click/touch events; the visible circle below provides the visual.
    nodeGroup.append("circle")
      .attr("r", 22)
      .attr("fill", "transparent")
      .style("cursor", "pointer")
      .on("click", handleNodeClick);

    // Visible node circle (r:8 = 16px visual diameter)
    nodeGroup.append("circle")
      .attr("class", "node-ring")
      .attr("r", 8)
      .attr("fill", (d: GraphNode) => TYPE_COLORS[d.group] || MUTED_TEXT)
      .attr("stroke", "#fff")
      .attr("stroke-width", 1.5)
      .style("cursor", "pointer")
      .style("pointer-events", "none"); // Hit area handled by the transparent circle above

    // Node labels — the app's sans, haloed in ink so they stay legible over edges
    nodeGroup.append("text")
      .text((d: GraphNode) => d.name)
      .attr("x", 12)
      .attr("y", 4)
      .attr("fill", LABEL_TEXT)
      .attr("paint-order", "stroke")
      .attr("stroke", INK_BG)
      .attr("stroke-width", "3px")
      .attr("stroke-linejoin", "round")
      .style("font-size", "10.5px")
      .style("font-family", LABEL_FONT)
      .style("pointer-events", "none");

    function handleNodeClick(event: MouseEvent | KeyboardEvent, d: GraphNode) {
      event.stopPropagation();
      const typeMap: Record<string, string> = {
          [EntityType.NPC]: 'npc',
          [EntityType.LOCATION]: 'location',
          [EntityType.FACTION]: 'faction',
          [EntityType.ADVENTURE]: 'adventure',
          [EntityType.SCENE]: 'scene',
          [EntityType.ARTICLE]: 'article',
          [EntityType.ITEM]: 'item'
      };
      const mappedType = typeMap[d.group];
      if (mappedType) {
          onNodeSelect(mappedType, d.id);
      }
    }

    function handleNodeKeyDown(event: KeyboardEvent, d: GraphNode) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      handleNodeClick(event, d);
    }

    // Explicit focus indicator for keyboard users — the node group itself has
    // no visible chrome, so relying on the browser's default outline on an
    // SVG <g> is unreliable. Highlight the visible node circle instead.
    function handleNodeFocus(event: FocusEvent) {
      d3.select(event.currentTarget as SVGGElement).select<SVGCircleElement>("circle.node-ring")
        .attr("stroke", GOLD)
        .attr("stroke-width", 3);
    }

    function handleNodeBlur(event: FocusEvent) {
      d3.select(event.currentTarget as SVGGElement).select<SVGCircleElement>("circle.node-ring")
        .attr("stroke", "#fff")
        .attr("stroke-width", 1.5);
    }

    simulation.on("tick", () => {
      link
        .attr("x1", (d: GraphLink) => ((d.source as GraphNode).x ?? 0))
        .attr("y1", (d: GraphLink) => ((d.source as GraphNode).y ?? 0))
        .attr("x2", (d: GraphLink) => ((d.target as GraphNode).x ?? 0))
        .attr("y2", (d: GraphLink) => ((d.target as GraphNode).y ?? 0));

      linkLabel
        .attr("x", (d: GraphLink) => (((d.source as GraphNode).x ?? 0) + ((d.target as GraphNode).x ?? 0)) / 2)
        .attr("y", (d: GraphLink) => (((d.source as GraphNode).y ?? 0) + ((d.target as GraphNode).y ?? 0)) / 2);

      nodeGroup
        .attr("transform", (d: GraphNode) => `translate(${d.x},${d.y})`);

      // Continuously update position cache so the next render can restore positions
      simulationNodes.forEach(n => {
        if (n.x !== undefined && n.y !== undefined) {
          posCache.set(n.id, { x: n.x, y: n.y });
        }
      });
    });

    function dragstarted(event: any, d: GraphNode) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    }

    function dragged(event: any, d: GraphNode) {
      d.fx = event.x;
      d.fy = event.y;
    }

    function dragended(event: any, d: GraphNode) {
      if (!event.active) simulation.alphaTarget(0);
      d.fx = null;
      d.fy = null;
    }

    return () => simulation.stop();

  }, [nodes, links, onNodeSelect]);

  useEffect(() => {
    const cleanup = initializeGraph();
    return () => {
      if (cleanup) cleanup();
    }
  }, [initializeGraph]);

  const toggleFilter = (type: EntityType) => {
      setFilters(prev => ({...prev, [type]: !prev[type]}));
  };

  const showEverything = () => setFilters(ALL_FILTERS_ON);

  const handleResetView = () => {
      if (svgRef.current && zoomRef.current) {
          d3.select(svgRef.current)
            .transition()
            .duration(300)
            .call(zoomRef.current.transform, d3.zoomIdentity);
      }
  };

  const FILTER_ROWS: { type: EntityType; label: string }[] = [
      { type: EntityType.FACTION, label: 'Factions' },
      { type: EntityType.NPC, label: 'NPCs' },
      { type: EntityType.LOCATION, label: 'Locations' },
      { type: EntityType.ADVENTURE, label: 'Adventures' },
      { type: EntityType.SCENE, label: 'Scenes' },
      { type: EntityType.ARTICLE, label: 'Lore' },
      { type: EntityType.ITEM, label: 'Items' },
  ];
  const activeFilterCount = FILTER_ROWS.filter(row => filters[row.type]).length;

  // Empty state: the campaign has nothing the graph could draw. (When it does
  // but the filters hide everything, the graph stays up with its filters —
  // see the overlay below — so there is always a way back.)
  if (!hasAnyEntities) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-white/[0.07] bg-slate-950 px-8">
        <Icons.WorldGraph className="w-12 h-12 text-slate-700" aria-hidden="true" />
        <p className="max-w-xs text-center text-sm italic text-slate-400">
          No entity relationships to display. Create NPCs, locations, and factions to see connections.
        </p>
      </div>
    );
  }

  // Fills its parent: the host must give this a definite height (e.g. a
  // `flex-1 min-h-0` child of a full-height column). D3 measures it on mount.
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden rounded-2xl border border-white/[0.07] bg-slate-950" ref={containerRef}>
      {/* Filter panel — top-left, collapsible (collapsed by default on a phone) */}
      <div className="absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-44 flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-slate-900/85 shadow-float backdrop-blur">
        <button
          type="button"
          onClick={() => setFiltersOpen(open => !open)}
          aria-expanded={filtersOpen}
          aria-controls={filtersPanelId}
          className="flex min-h-10 w-full flex-shrink-0 items-center gap-2 px-3 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 md:min-h-9"
        >
          <Icons.Filter className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" aria-hidden="true" />
          <span className="flex-1">Filters</span>
          <span className="text-[11px] font-medium tabular-nums text-slate-400">{activeFilterCount}/{FILTER_ROWS.length}</span>
          <Icons.ChevronDown
            className={twMerge('h-3.5 w-3.5 flex-shrink-0 text-slate-400 transition-transform', filtersOpen ? 'rotate-180' : '')}
            aria-hidden="true"
          />
        </button>
        {filtersOpen && (
          <div id={filtersPanelId} className="custom-scrollbar flex min-h-0 flex-col gap-0.5 overflow-y-auto border-t border-white/[0.06] p-1.5">
            {FILTER_ROWS.map(row => (
              <FilterToggle
                key={row.type}
                label={row.label}
                color={TYPE_COLORS[row.type]}
                active={filters[row.type]}
                onClick={() => toggleFilter(row.type)}
              />
            ))}
          </div>
        )}
      </div>

      {/* View control — top-right, reachable whether or not the filters are open */}
      <Button
        variant="secondary"
        size="sm"
        onClick={handleResetView}
        title="Reset pan and zoom to initial view"
        className="absolute right-3 top-3 z-10 min-h-10 backdrop-blur md:min-h-8"
      >
        <Icons.RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
        Reset View
      </Button>

      <svg ref={svgRef} className="w-full h-full"></svg>

      {/* The filters hide everything: say so over the empty canvas, one click back. */}
      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 text-center">
            <p className="text-sm italic text-slate-400">Nothing matches these filters.</p>
            <Button variant="secondary" size="sm" onClick={showEverything} className="min-h-10 md:min-h-8">
              Show everything
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

const FilterToggle = ({ label, color, active, onClick }: { label: string, color: string, active: boolean | undefined, onClick: () => void }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={!!active}
        className={twMerge(
            "flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-xs font-medium transition-colors md:min-h-8",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
            active ? "bg-white/[0.06] text-slate-100" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
        )}
    >
        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: active ? color : HAIRLINE }} aria-hidden="true" />
        {label}
    </button>
);
