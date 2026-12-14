// Publication Map renderer supplied in publication-map.zip, scoped to this mount.
export function mountPublicationMap(root, publications, settings) {
  const document = root.ownerDocument;
  const window = document.defaultView;
  const listeners = new window.AbortController();

  const types = [
    { key: "Book", label: "Books", color: "var(--book)" },
    { key: "Journal", label: "Journals", color: "var(--journal)" },
    { key: "Conference", label: "Conferences", color: "var(--conference)" },
    { key: "Minor", label: "Minor", color: "var(--minor)" }
  ];
  const byId = new Map(publications.map(paper => [paper.id, paper]));
  const citing = new Map(publications.map(paper => [paper.id, []]));
  const citationLinks = publications.flatMap(paper => paper.refs.map(id => {
    citing.get(id).push(paper.id);
    return { source: id, target: paper.id };
  }));
  const linked = publications.filter(paper => paper.refs.length || citing.get(paper.id).length).map(paper => paper.id);
  const linkedIds = new Set(linked);
  const unlinked = publications.filter(paper => !linkedIds.has(paper.id)).map(paper => paper.id);
  const partitionCache = new Map();
  let eigenvectors;
  let clusterGroups = [];
  let clusterByPaper = new Map();
  const hasTotals = publications.some(paper => paper.citations !== null);
  const portfolioCount = paper => citing.get(paper.id).length;
  const rank = paper => hasTotals ? paper.citations ?? -1 : portfolioCount(paper);
  function compareCitations(a, b) {
    return rank(b) - rank(a) || b.year - a.year;
  }
  const mostCited = [...publications].sort(compareCitations);
  const enabledTypes = new Set(types.map(type => type.key));
  const colors = new Map(types.map(type => [type.key, type.color]));
  const width = 1020;
  const plotTop = 15;
  let plotBottom = 515;
  let height = 566;
  const firstYear = Math.min(...publications.map(paper => paper.year));
  const lastYear = Math.max(...publications.map(paper => paper.year));
  function yearX(year, clustered = false) {
    let start = 48;
    if (clustered) start = clusterGroups.some(group => group.labelLines.length > 1) ? 278 : 160;
    if (firstYear === lastYear) return (start + 972) / 2;
    return start + (year - firstYear) * (972 - start) / (lastYear - firstYear);
  }
  const maxCitations = mostCited[0].citations ?? 0;
  const maxPortfolio = Math.max(...publications.map(portfolioCount));
  const maxRank = hasTotals ? maxCitations : maxPortfolio;
  const radius = paper => Math.sqrt(3.6 ** 2 + (19 ** 2 - 3.6 ** 2) * Math.max(0, rank(paper)) / (maxRank || 1));
  const number = new Intl.NumberFormat("en");
  function citationText(paper) {
    if (paper.citations !== null) return `${number.format(paper.citations)} ${paper.citations === 1 ? "citation" : "citations"}`;
    const count = portfolioCount(paper);
    return (hasTotals ? "Total not recorded · " : "") + `Cited by ${count} ${count === 1 ? "paper" : "papers"} here`;
  }
  const graph = root.querySelector("#graph");
  const plot = root.querySelector("#plot");
  const clusterMethod = root.querySelector("#cluster-method");
  const figure = root.querySelector("#figure");
  const tooltip = root.querySelector("#paper-tooltip");
  const nodes = root.querySelector("#nodes");
  const lines = root.querySelector("#edges");
  const search = root.querySelector("#search");
  const sidebar = root.querySelector("#sidebar");
  const timeline = root.querySelector("#timeline");
  const clusterLayer = root.querySelector("#clusters");
  const hubLabels = root.querySelector("#hub-labels");
  const timelineToggle = root.querySelector("#timeline-layout");
  const clusterToggle = root.querySelector("#cluster-layout");
  const clusterOptions = root.querySelector("#clustering-options");
  const clusterAlgorithm = root.querySelector("#cluster-algorithm");
  const clusterCount = root.querySelector("#cluster-count");
  const clusterCountControl = root.querySelector("#cluster-count-control");
  const clusterCountOutput = root.querySelector("#cluster-count-output");
  clusterCount.max = Math.max(1, Math.min(Number(clusterCount.max), linked.length));
  clusterCount.value = Math.min(Number(clusterCount.value), Number(clusterCount.max));
  clusterCountOutput.value = clusterCount.value;
  const layoutReset = root.querySelector("#reset-layout");
  const totalRange = setupRange("total", maxCitations);
  const portfolioRange = setupRange("portfolio", maxPortfolio);
  root.querySelector("#size-help").textContent = maxRank === 0 ? "" : hasTotals
    ? "Size reflects total citations. " : "Size reflects citing papers in this portfolio. ";
  const citationReset = root.querySelector("#clear-citation-filters");
  const incidentLinks = new Map(publications.map(paper => [paper.id, []]));
  for (const edge of citationLinks) {
    incidentLinks.get(edge.source).push(edge);
    incidentLinks.get(edge.target).push(edge);
  }
  const nodeElements = new Map();
  const positions = new Map();
  const layoutCache = new Map();
  const hubLabelElements = new Map();
  const hubs = mostCited.slice(0, 6);
  let matches = publications;
  let visibleIds = new Set(byId.keys());
  let selected = null;
  let focused = false;
  let tabStop = null;
  let zoom = 1;
  let viewX = 0;
  let viewY = 0;
  let customLayout = false;
  let drag = null;
  let suppressClick = false;

  function svg(tag, attrs, text) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function html(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function dot(kind) {
    const element = html("span", "dot");
    element.style.setProperty("--type", colors.get(kind));
    element.setAttribute("aria-hidden", "true");
    return element;
  }

  /**
   * Louvain modularity optimization (Blondel et al., 2008).
   * Each citation contributes one undirected edge for grouping. Arrow direction
   * remains in citationLinks for rendering and publication details.
   */
  function louvainCommunities(ids, links) {
    const index = new Map(ids.map((id, i) => [id, i]));
    let members = ids.map(id => [id]);
    let edges = links.map(({ source, target }) => [index.get(source), index.get(target), 1]);
    const random = seededRandom(41339);

    while (edges.length) {
      const count = members.length;
      const neighbors = members.map(() => new Map());
      const degree = members.map(() => 0);
      for (const [from, to, weight] of edges) {
        degree[from] += weight;
        degree[to] += weight;
        if (from !== to) {
          neighbors[from].set(to, (neighbors[from].get(to) ?? 0) + weight);
          neighbors[to].set(from, (neighbors[to].get(from) ?? 0) + weight);
        }
      }

      const twiceWeight = degree.reduce((sum, value) => sum + value, 0);
      const assignment = members.map((_, i) => i);
      const volume = [...degree];
      const order = [...assignment];
      for (let i = count - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }

      // Optimize one level by moving a vertex to an adjacent community whenever it raises modularity.
      let moved;
      do {
        moved = false;
        for (const vertex of order) {
          const previous = assignment[vertex];
          const vertexDegree = degree[vertex];
          const weights = new Map();
          for (const [neighbor, weight] of neighbors[vertex]) {
            const community = assignment[neighbor];
            weights.set(community, (weights.get(community) ?? 0) + weight);
          }

          volume[previous] -= vertexDegree;
          let best = previous;
          let bestScore = (weights.get(previous) ?? 0) - vertexDegree * volume[previous] / twiceWeight;
          for (const [community, weight] of weights) {
            const score = weight - vertexDegree * volume[community] / twiceWeight;
            if (score > bestScore + 1e-10) {
              best = community;
              bestScore = score;
            }
          }
          volume[best] += vertexDegree;
          assignment[vertex] = best;
          if (best !== previous) moved = true;
        }
      } while (moved);

      const groupIndex = new Map();
      const nextMembers = [];
      for (const [vertex, community] of assignment.entries()) {
        if (!groupIndex.has(community)) {
          groupIndex.set(community, nextMembers.length);
          nextMembers.push([]);
        }
        nextMembers[groupIndex.get(community)].push(...members[vertex]);
      }
      if (nextMembers.length === count) break;

      // Contract communities into weighted vertices. Their internal edges become self-loops.
      const nextEdges = nextMembers.map(() => new Map());
      for (const [source, target, weight] of edges) {
        const a = groupIndex.get(assignment[source]);
        const b = groupIndex.get(assignment[target]);
        const from = Math.min(a, b);
        const to = Math.max(a, b);
        nextEdges[from].set(to, (nextEdges[from].get(to) ?? 0) + weight);
      }
      edges = nextEdges.flatMap((targets, from) =>
        Array.from(targets, ([to, weight]) => [from, to, weight])
      );
      members = nextMembers;
    }
    return members.sort((a, b) => b.length - a.length || Math.min(...a) - Math.min(...b));
  }

  /**
   * Spectral clustering after Ng, Jordan and Weiss (2001).
   * Embed the undirected citation graph using the leading eigenvectors of
   * D^(-1/2) A D^(-1/2). K-means operates on the row-normalized embedding.
   */
  function citationEigenvectors(ids, links) {
    const indexById = new Map(ids.map((id, index) => [id, index]));
    const count = ids.length;
    const adjacency = ids.map(() => new Float64Array(count));
    const degrees = new Float64Array(count);
    for (const { source, target } of links) {
      const from = indexById.get(source);
      const to = indexById.get(target);
      adjacency[from][to]++;
      adjacency[to][from]++;
      degrees[from]++;
      degrees[to]++;
    }
    const normalized = adjacency.map((row, i) => row.map((weight, j) =>
      weight ? weight / Math.sqrt(degrees[i] * degrees[j]) : 0
    ));
    return symmetricEigenvectors(normalized);
  }

  // Jacobi rotations diagonalize the symmetric matrix and preserve an orthonormal basis.
  function symmetricEigenvectors(matrix) {
    const count = matrix.length;
    const vectors = matrix.map((_, index) => {
      const row = new Float64Array(count);
      row[index] = 1;
      return row;
    });
    const tolerance = 1e-10;
    for (let sweep = 0; sweep < 40; sweep++) {
      let largest = 0;
      for (let a = 0; a < count - 1; a++) {
        const rowA = matrix[a];
        for (let b = a + 1; b < count; b++) {
          const rowB = matrix[b];
          const coupling = rowA[b];
          largest = Math.max(largest, Math.abs(coupling));
          if (Math.abs(coupling) < tolerance) continue;
          const ratio = (rowB[b] - rowA[a]) / (2 * coupling);
          const tangent = (ratio < 0 ? -1 : 1) / (Math.abs(ratio) + Math.hypot(1, ratio));
          const cosine = 1 / Math.hypot(1, tangent);
          const sine = tangent * cosine;
          rowA[a] -= tangent * coupling;
          rowB[b] += tangent * coupling;
          rowA[b] = rowB[a] = 0;
          for (let row = 0; row < count; row++) {
            if (row !== a && row !== b) {
              const left = rowA[row];
              const right = rowB[row];
              rowA[row] = matrix[row][a] = cosine * left - sine * right;
              rowB[row] = matrix[row][b] = sine * left + cosine * right;
            }
            const basis = vectors[row];
            const left = basis[a];
            const right = basis[b];
            basis[a] = cosine * left - sine * right;
            basis[b] = sine * left + cosine * right;
          }
        }
      }
      if (largest < tolerance) break;
    }

    const order = matrix.map((_, index) => index).sort((a, b) => matrix[b][b] - matrix[a][a]);
    return vectors.map(row => Float64Array.from(order, index => row[index]));
  }

  function spectralKMeans(ids, eigenvectors, k) {
    const points = eigenvectors.map(row => {
      const leading = row.slice(0, k);
      const length = Math.hypot(...leading) || 1;
      return leading.map(value => value / length);
    });
    const assignments = kMeans(points, k);
    const groups = Array.from({ length: k }, () => []);
    assignments.forEach((cluster, index) => groups[cluster].push(ids[index]));
    return groups;
  }

  function squaredDistance(left, right) {
    let distance = 0;
    for (let axis = 0; axis < left.length; axis++) distance += (left[axis] - right[axis]) ** 2;
    return distance;
  }

  function seededRandom(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
  }

  function kMeans(points, k) {
    const random = seededRandom(56239);
    const dimensions = points[0].length;
    let bestAssignment;
    let bestCost = Infinity;
    for (let restart = 0; restart < 5; restart++) {
      // K-means++ chooses new seeds with probability proportional to squared distance.
      const seeds = [Math.floor(random() * points.length)];
      const weights = points.map(() => Infinity);
      while (seeds.length < k) {
        const latest = points[seeds.at(-1)];
        let total = 0;
        for (let i = 0; i < points.length; i++) {
          weights[i] = Math.min(weights[i], squaredDistance(points[i], latest));
          total += weights[i];
        }
        let threshold = random() * total;
        const next = weights.findIndex(weight => (threshold -= weight) < 0);
        seeds.push(next === -1 ? points.findIndex((_, index) => !seeds.includes(index)) : next);
      }
      let centers = seeds.map(index => points[index]);
      let assignments = points.map(() => -1);
      for (let step = 0; step < 100; step++) {
        const counts = new Uint32Array(k);
        const distances = new Float64Array(points.length);
        const next = points.map((point, index) => {
          let closest = Math.max(0, assignments[index]);
          let cost = squaredDistance(point, centers[closest]);
          for (let group = 0; group < k; group++) {
            const alternative = squaredDistance(point, centers[group]);
            if (alternative < cost) { closest = group; cost = alternative; }
          }
          counts[closest]++;
          distances[index] = cost;
          return closest;
        });

        // Give an empty cluster the farthest point from a cluster that has points to spare.
        for (let group = 0; group < k; group++) {
          if (counts[group]) continue;
          let farthest = -1;
          for (let index = 0; index < next.length; index++) {
            if (counts[next[index]] > 1 && (farthest === -1 || distances[index] > distances[farthest])) farthest = index;
          }
          counts[next[farthest]]--;
          counts[group]++;
          next[farthest] = group;
        }
        centers = Array.from({ length: k }, () => new Float64Array(dimensions));
        points.forEach((point, index) => {
          const group = next[index];
          for (let axis = 0; axis < dimensions; axis++) centers[group][axis] += point[axis] / counts[group];
        });
        if (next.every((group, index) => group === assignments[index])) break;
        assignments = next;
      }
      const cost = points.reduce((sum, point, index) => sum + squaredDistance(point, centers[assignments[index]]), 0);
      if (cost < bestCost) {
        bestCost = cost;
        bestAssignment = assignments;
      }
    }
    return bestAssignment;
  }


  function loadPartition(key) {
    if (!partitionCache.has(key)) {
      const useKMeans = clusterAlgorithm.value === "kmeans";
      const k = clusterCount.valueAsNumber;
      let partition = [];
      if (linked.length) {
        if (useKMeans && k > 1) {
          eigenvectors ??= citationEigenvectors(linked, citationLinks);
          partition = spectralKMeans(linked, eigenvectors, k);
        } else {
          partition = useKMeans ? [linked] : louvainCommunities(publications.map(paper => paper.id), citationLinks)
            .filter(ids => linkedIds.has(ids[0]));
        }
      }
      const groups = partition
        .sort((a, b) => b.length - a.length || Math.min(...a) - Math.min(...b))
        .map((papers, index) => {
          const customName = useKMeans ? settings.kmeans_labels?.[k]?.[index]?.trim() : null;
          const label = customName || `${useKMeans ? "Cluster" : "Community"} ${index + 1}`;
          return { papers, label, labelLines: wrapLabel(label), unlinked: false };
        });
      if (unlinked.length) groups.push({
        papers: unlinked, label: "Unlinked papers", labelLines: ["Unlinked papers"], unlinked: true
      });
      const byPaper = new Map(groups.flatMap((group, index) => group.papers.map(id => [id, index])));
      partitionCache.set(key, { groups, byPaper });
    }
    const active = partitionCache.get(key);
    clusterGroups = active.groups;
    clusterByPaper = active.byPaper;
  }

  function wrapLabel(label) {
    const lines = [];
    for (const word of label.split(/\s+/).flatMap(word => word.match(/.{1,28}/gu) ?? [])) {
      const last = lines.at(-1);
      if (last && last.length + word.length < 28) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  }

  function clusterRegions(withYears) {
    const count = clusterGroups.length;
    if (withYears) {
      const rowHeight = (plotBottom - plotTop) / count;
      return clusterGroups.map((_, index) => ({ x: 12, y: plotTop + index * rowHeight, w: 996, h: rowHeight - 3 }));
    }
    const columns = Math.min(4, Math.ceil(Math.sqrt(count)));
    const rows = Math.ceil(count / columns);
    const padding = 12;
    const w = (width - 2 * padding - (columns - 1) * padding) / columns;
    const h = (plotBottom - plotTop - (rows + 1) * padding) / rows;
    return clusterGroups.map((_, index) => {
      const row = Math.floor(index / columns);
      const inRow = Math.min(columns, count - row * columns);
      return {
        x: (width - inRow * w - (inRow - 1) * padding) / 2 + index % columns * (w + padding),
        y: plotTop + padding + row * (h + padding), w, h
      };
    });
  }

  function renderLayoutGuides(layout) {
    const withYears = timelineToggle.checked;
    const withClusters = clusterToggle.checked;
    timeline.replaceChildren();
    clusterLayer.replaceChildren();
    if (withYears) {
      const step = Math.max(1, Math.ceil((lastYear - firstYear) / 11));
      for (let year = firstYear; year <= lastYear; year += step) {
        const x = yearX(year, withClusters);
        timeline.append(svg("line", { x1: x, x2: x, y1: plotTop, y2: plotBottom + 5, class: "guide" }));
        timeline.append(svg("text", { x, y: plotBottom + 24, "text-anchor": "middle", class: "axis-label" }, year));
      }
    }
    if (withClusters) {
      for (const [index, region] of clusterRegions(withYears).entries()) {
        const group = clusterGroups[index];
        clusterLayer.append(svg("rect", {
          x: region.x, y: region.y, width: region.w, height: region.h, rx: 7,
          class: group.unlinked ? "cluster-region unlinked" : "cluster-region",
          "data-cluster": index
        }));
        const x = region.x + 11;
        const lineHeight = 14;
        const lastLine = group.labelLines.length - 1;
        const y = withYears ? region.y + region.h / 2 + 4 - lastLine * lineHeight / 2 : region.y + 20;
        const label = svg("text", { x, y, class: "cluster-label" });
        for (const [row, line] of group.labelLines.entries()) {
          const count = row === lastLine ? ` · ${group.papers.length}` : "";
          label.append(svg("tspan", { x, dy: row ? lineHeight : 0 }, `${row ? " " : ""}${line}${count}`));
        }
        clusterLayer.append(label);
      }
    }
    clusterMethod.hidden = !withClusters;
    if (withClusters) {
      clusterMethod.textContent = clusterAlgorithm.value === "kmeans"
        ? `K-means forms ${clusterCount.value} clusters from a spectral embedding of the citation graph. Unlinked papers share a display area.`
        : "Louvain groups publications by citation links within this portfolio. Unlinked papers share a display area.";
    }
    graph.dataset.layout = layout;
  }

  function timelinePositions(withClusters) {
    const result = new Map();
    const regions = withClusters ? clusterRegions(true) : [];
    for (const paper of mostCited) {
      const r = radius(paper);
      const region = withClusters ? regions[clusterByPaper.get(paper.id)] : { y: plotTop, h: plotBottom - plotTop };
      const margin = withClusters ? Math.min(r + 6, region.h / 2 - 1) : 24;
      const fraction = ((paper.id + 1) * 0.61803398875) % 1;
      const desiredY = region.y + margin + fraction * (region.h - margin * 2);
      const x = yearX(paper.year, withClusters);
      let best;
      let bestScore = Infinity;
      const offsets = withClusters ? [0, -6, 6, -12, 12, -19, 19] : [0, -7, 7, -14, 14];
      for (const dx of offsets) {
        for (let y = region.y + margin; y <= region.y + region.h - margin; y += 6) {
          let score = Math.abs(y - desiredY) + Math.abs(dx) * 2;
          for (const neighbor of result.values()) {
            const overlap = r + neighbor.r + 6 - Math.hypot(x + dx - neighbor.x, y - neighbor.y);
            if (overlap > 0) score += overlap * overlap * 22;
          }
          if (score < bestScore) {
            best = { x: x + dx, y, r };
            bestScore = score;
          }
        }
      }
      result.set(paper.id, best);
    }
    return result;
  }

  function clusterPositions() {
    const result = new Map();
    for (const [index, region] of clusterRegions(false).entries()) {
      const cx = region.x + region.w / 2;
      const group = clusterGroups[index];
      const labelHeight = 24 + (group.labelLines.length - 1) * 14;
      const cy = region.y + (region.h + labelHeight) / 2;
      const papers = group.papers.map(id => byId.get(id))
        .sort(compareCitations);
      const placed = [];
      papers.forEach((paper, index) => {
        const angle = index * Math.PI * (3 - Math.sqrt(5));
        const distance = Math.sqrt(index / papers.length);
        const r = radius(paper);
        const desiredX = cx + Math.cos(angle) * distance * (region.w / 2 - 24);
        const desiredY = cy + Math.sin(angle) * distance * ((region.h - labelHeight) / 2 - 18);
        let best;
        let bestScore = Infinity;
        for (let x = region.x + r + 8; x <= region.x + region.w - r - 8; x += 6) {
          for (let y = region.y + r + labelHeight + 3; y <= region.y + region.h - r - 8; y += 6) {
            let score = Math.hypot(x - desiredX, y - desiredY);
            for (const other of placed) {
              const overlap = r + other.r + 4 - Math.hypot(x - other.x, y - other.y);
              if (overlap > 0) score += overlap * overlap * 18;
            }
            if (score < bestScore) {
              best = { x, y, r };
              bestScore = score;
            }
          }
        }
        placed.push(best);
        result.set(paper.id, best);
      });
    }
    return result;
  }

  function distancesFrom(id) {
    const distance = new Map([[id, 0]]);
    const queue = [id];
    for (let index = 0; index < queue.length; index++) {
      const here = queue[index];
      for (const neighbor of [...byId.get(here).refs, ...citing.get(here)]) {
        if (distance.has(neighbor)) continue;
        distance.set(neighbor, distance.get(here) + 1);
        queue.push(neighbor);
      }
    }
    return distance;
  }

  function hubPositions() {
    const centers = [
      { x: 490, y: 237 }, { x: 211, y: 136 }, { x: 775, y: 136 },
      { x: 215, y: 375 }, { x: 779, y: 382 }, { x: 504, y: 419 }
    ].slice(0, hubs.length);
    const distances = hubs.map(paper => distancesFrom(paper.id));
    const groups = centers.map(() => []);
    const result = new Map();
    const membership = new Map();
    hubs.forEach((paper, index) => {
      result.set(paper.id, { ...centers[index], r: radius(paper) });
      membership.set(paper.id, index);
    });
    const satellites = mostCited.filter(paper => !membership.has(paper.id));
    const distanceTo = (paper, group) => distances[group].get(paper.id) ?? 9;
    satellites.sort((a, b) =>
      Math.min(...groups.map((_, group) => distanceTo(a, group))) -
      Math.min(...groups.map((_, group) => distanceTo(b, group)))
    );
    for (const paper of satellites) {
      let best = 0;
      let bestScore = Infinity;
      for (const [group, members] of groups.entries()) {
        const score = distanceTo(paper, group) + members.length / 40;
        if (score < bestScore) {
          best = group;
          bestScore = score;
        }
      }
      groups[best].push(paper);
      membership.set(paper.id, best);
    }
    const origins = new Map();
    groups.forEach((papers, group) => {
      const center = centers[group];
      papers.forEach((paper, index) => {
        const angle = index * Math.PI * (3 - Math.sqrt(5)) + group;
        const ring = 34 + 17 * Math.sqrt(index + 1);
        const point = {
          x: center.x + Math.cos(angle) * ring * 1.18,
          y: center.y + Math.sin(angle) * ring * .79,
          r: radius(paper)
        };
        result.set(paper.id, point);
        origins.set(paper.id, { x: point.x, y: point.y });
      });
    });

    const fixed = new Set(hubs.map(paper => paper.id));
    const entries = [...result];
    for (let iteration = 0; iteration < 72; iteration++) {
      for (const edge of citationLinks) {
        const from = result.get(edge.source);
        const to = result.get(edge.target);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const distance = Math.hypot(dx, dy) || 1;
        const related = membership.get(edge.source) === membership.get(edge.target);
        const pull = Math.max(0, distance - (related ? 53 : 195)) / distance * (related ? .023 : .003);
        if (!fixed.has(edge.source)) { from.x += dx * pull; from.y += dy * pull; }
        if (!fixed.has(edge.target)) { to.x -= dx * pull; to.y -= dy * pull; }
      }
      for (let i = 0; i < entries.length; i++) {
        const [id, current] = entries[i];
        for (let j = i + 1; j < entries.length; j++) {
          const [otherId, other] = entries[j];
          const dx = other.x - current.x;
          const dy = other.y - current.y;
          const minimum = current.r + other.r + (fixed.has(id) || fixed.has(otherId) ? 18 : 8);
          if (Math.abs(dx) >= minimum || Math.abs(dy) >= minimum) continue;
          const distance = Math.hypot(dx, dy) || .01;
          const push = Math.max(0, minimum - distance) / distance * .36;
          if (!fixed.has(id)) { current.x -= dx * push; current.y -= dy * push; }
          if (!fixed.has(otherId)) { other.x += dx * push; other.y += dy * push; }
        }
        if (fixed.has(id)) continue;
        const origin = origins.get(id);
        current.x = Math.max(26, Math.min(width - 26, current.x + (origin.x - current.x) * .035));
        current.y = Math.max(plotTop + 24, Math.min(plotBottom - 24, current.y + (origin.y - current.y) * .035));
      }
    }
    return result;
  }

  function currentLayout() {
    if (timelineToggle.checked) return clusterToggle.checked ? "timeline-clusters" : "timeline";
    return clusterToggle.checked ? "clusters" : "hubs";
  }

  function placeNodes() {
    const layout = currentLayout();
    const clustered = clusterToggle.checked;
    const useKMeans = clusterAlgorithm.value === "kmeans";
    clusterOptions.hidden = !clustered;
    clusterCountControl.hidden = !useKMeans;
    const partitionKey = useKMeans ? `kmeans-${clusterCount.value}` : "louvain";
    const cacheKey = clustered ? `${layout}-${partitionKey}` : layout;
    let plotHeight = 500;
    if (clustered) {
      loadPartition(partitionKey);
      const count = clusterGroups.length;
      const longestLabel = Math.max(...clusterGroups.map(group => group.labelLines.length));
      const laneHeight = Math.max(58, (longestLabel - 1) * 14 + 34);
      const minimum = timelineToggle.checked ? count * laneHeight
        : Math.ceil(count / Math.min(4, Math.ceil(Math.sqrt(count)))) * 152;
      plotHeight = Math.max(500, minimum);
    }
    plotBottom = plotTop + plotHeight;
    height = plotBottom + 51;
    plot.setAttribute("height", plotBottom - plotTop);
    graph.style.setProperty("--graph-height", height);
    root.querySelector("#custom-layout").setAttribute("y", plotBottom + 24);
    if (!layoutCache.has(cacheKey)) {
      const initial = timelineToggle.checked ? timelinePositions(clustered)
        : clustered ? clusterPositions() : hubPositions();
      layoutCache.set(cacheKey, initial);
    }
    positions.clear();
    for (const [id, point] of layoutCache.get(cacheKey)) positions.set(id, { ...point });
    renderLayoutGuides(layout);
    setCustomLayout(false);
  }

  function linkPath(source, target) {
    const from = positions.get(source);
    const to = positions.get(target);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance < from.r + to.r + 6) {
      const reach = Math.max(from.r, to.r) + 30;
      const side = from.y < plotTop + reach ? 1 : -1;
      const startY = from.y + side * (from.r + 1) * 0.8;
      const endY = to.y + side * (to.r + 2) * 0.8;
      return `M${from.x - (from.r + 1) * 0.6},${startY}
        C${from.x - reach},${from.y + reach * side} ${to.x + reach},${to.y + reach * side}
        ${to.x + (to.r + 2) * 0.6},${endY}`;
    }
    const bend = Math.min(26, distance * 0.17);
    const cx = (from.x + to.x) / 2 - dy / distance * bend;
    const cy = (from.y + to.y) / 2 + dx / distance * bend;
    const startLength = Math.hypot(cx - from.x, cy - from.y);
    const endLength = Math.hypot(cx - to.x, cy - to.y);
    const start = from.r + 1;
    const end = to.r + 2;
    return `M${from.x + (cx - from.x) * start / startLength},${from.y + (cy - from.y) * start / startLength}
      Q${cx},${cy} ${to.x + (cx - to.x) * end / endLength},${to.y + (cy - to.y) * end / endLength}`;
  }

  function positionNode(id) {
    const { x, y } = positions.get(id);
    nodeElements.get(id).setAttribute("transform", `translate(${x} ${y})`);
    const label = hubLabelElements.get(id);
    if (label) {
      label.setAttribute("x", x);
      label.setAttribute("y", y + positions.get(id).r + 14);
    }
  }

  function positionLink(edge) {
    edge.element.setAttribute("d", linkPath(edge.source, edge.target));
    edge.element.classList.toggle("between-communities", clusterByPaper.get(edge.source) !== clusterByPaper.get(edge.target));
  }

  function setCustomLayout(value) {
    customLayout = value;
    timeline.toggleAttribute("hidden", value || !timelineToggle.checked);
    clusterLayer.toggleAttribute("hidden", value || !clusterToggle.checked);
    hubLabels.toggleAttribute("hidden", currentLayout() !== "hubs");
    root.querySelector("#custom-layout").toggleAttribute("hidden", !value);
    layoutReset.disabled = !value;
  }

  function moveNode(id, x, y) {
    const point = positions.get(id);
    point.x = Math.max(point.r + 12, Math.min(width - point.r - 12, x));
    point.y = Math.max(plotTop + point.r + 6, Math.min(plotBottom - point.r - 6, y));
    positionNode(id);
    for (const edge of incidentLinks.get(id)) positionLink(edge);
    if (!customLayout) setCustomLayout(true);
    tooltip.hidden = true;
  }

  function showTooltip(paper, anchor) {
    tooltip.replaceChildren(
      html("strong", "", paper.title),
      document.createTextNode(`${paper.format} · ${paper.year} · ${citationText(paper)}`)
    );
    tooltip.hidden = false;
    const bounds = figure.getBoundingClientRect();
    const point = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(point.left - bounds.left + 17, bounds.width - tooltip.offsetWidth - 8));
    const above = point.top - bounds.top - tooltip.offsetHeight - 8;
    const top = above > 5 ? above : point.bottom - bounds.top + 6;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function renderNetwork() {
    for (const edge of citationLinks) {
      const path = svg("path", {
        class: "edge", "data-cited": edge.source, "data-citing": edge.target, "marker-end": "url(#arrow)"
      });
      edge.element = path;
      positionLink(edge);
      lines.append(path);
    }
    for (const paper of publications) {
      const { x, y, r } = positions.get(paper.id);
      const node = svg("g", {
        class: "node", transform: `translate(${x} ${y})`, role: "button", tabindex: "-1",
        "aria-label": `${paper.title}, ${paper.format}, ${paper.year}, ${citationText(paper)}`,
        "aria-pressed": "false", "data-id": paper.id
      });
      node.style.setProperty("--type", colors.get(paper.kind));
      const hit = svg("circle", { r: Math.max(r + 2, 9), fill: "transparent" });
      node.append(hit, svg("circle", { r, class: "bubble" }), svg("circle", { r: r + 3, class: "ring" }));
      node.addEventListener("pointerenter", event => {
        if (event.pointerType === "mouse" && !drag) showTooltip(paper, hit);
      });
      node.addEventListener("pointerleave", () => { tooltip.hidden = true; });
      node.addEventListener("focus", () => {
        moveTabStop(paper.id);
        showTooltip(paper, hit);
      });
      node.addEventListener("blur", () => { tooltip.hidden = true; });
      node.addEventListener("click", event => {
        if (suppressClick && event.detail > 0) return;
        selectPaper(paper.id);
        if (event.pointerType === "touch" && matchMedia("(max-width: 1050px)").matches) {
          sidebar.scrollIntoView({ block: "nearest" });
        }
      });
      node.addEventListener("keydown", event => handleNodeKey(event, paper.id));
      nodeElements.set(paper.id, node);
      nodes.append(node);
    }
    for (const paper of hubs) {
      const title = paper.title.length <= 27 ? paper.title : paper.title.slice(0, 27).replace(/\s+\S*$/, "") + "…";
      const label = svg("text", { class: "hub-label" }, title);
      hubLabelElements.set(paper.id, label);
      hubLabels.append(label);
      positionNode(paper.id);
    }
  }

  function moveTabStop(id) {
    if (tabStop !== null) nodeElements.get(tabStop).setAttribute("tabindex", "-1");
    tabStop = id;
    if (id !== null) nodeElements.get(id).setAttribute("tabindex", "0");
  }

  function handleNodeKey(event, id) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectPaper(id);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      selectPaper(null);
      tooltip.hidden = true;
      return;
    }
    const direction = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[event.key];
    if (!direction) return;
    event.preventDefault();
    const origin = positions.get(id);
    if (event.altKey) {
      moveNode(id, origin.x + 8 * direction[0], origin.y + 8 * direction[1]);
      panToPaper(id);
      return;
    }
    let nearest = null;
    let bestDistance = Infinity;
    for (const candidate of visibleIds) {
      const point = positions.get(candidate);
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      if (dx * direction[0] + dy * direction[1] <= 0) continue;
      const distance = Math.hypot(dx, dy) + Math.abs(dx * direction[1] - dy * direction[0]) * 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = candidate;
      }
    }
    if (nearest !== null) {
      panToPaper(nearest);
      nodeElements.get(nearest).focus();
    }
  }

  const filterButtons = new Map();
  for (const type of types) {
    const button = html("button", "chip");
    button.type = "button";
    button.append(dot(type.key), document.createTextNode(type.label));
    button.setAttribute("aria-pressed", "true");
    button.addEventListener("click", () => {
      if (enabledTypes.has(type.key)) enabledTypes.delete(type.key);
      else enabledTypes.add(type.key);
      update();
    });
    filterButtons.set(type.key, button);
    root.querySelector("#filters").append(button);
  }

  function setupRange(key, maximum) {
    const lower = root.querySelector(`#${key}-min`);
    const upper = root.querySelector(`#${key}-max`);
    const track = lower.parentElement;
    const output = root.querySelector(`#${key}-output`);
    if (!maximum) {
      const message = key === "portfolio" ? "No links in this portfolio"
        : !hasTotals ? "No totals recorded in the workbook" : "All recorded totals are zero";
      track.parentElement.hidden = true;
      track.parentElement.after(html("p", "range-note", message));
    }
    function show() {
      const low = lower.valueAsNumber;
      const high = upper.valueAsNumber;
      track.style.setProperty("--low", `${100 * low / (maximum || 1)}%`);
      track.style.setProperty("--high", `${100 * high / (maximum || 1)}%`);
      lower.style.zIndex = high === 0 ? "0" : "1";
      output.value = `${number.format(low)}–${number.format(high)}`;
    }
    function reset() {
      lower.value = 0;
      upper.value = maximum;
      show();
    }
    for (const handle of [lower, upper]) {
      handle.max = maximum;
      handle.disabled = maximum === 0;
      handle.addEventListener("input", () => {
        if (lower.valueAsNumber > upper.valueAsNumber) {
          handle.value = handle === lower ? upper.value : lower.value;
        }
        show();
        update();
      });
    }
    track.addEventListener("click", event => {
      if (event.target !== track || !maximum) return;
      const rect = track.getBoundingClientRect();
      const fraction = (event.clientX - rect.left - 7.5) / (rect.width - 15);
      const value = Math.round(Math.max(0, Math.min(1, fraction)) * maximum);
      const fromLow = Math.abs(value - lower.valueAsNumber);
      const fromHigh = Math.abs(value - upper.valueAsNumber);
      const handle = fromLow === fromHigh ? (value <= lower.valueAsNumber ? lower : upper)
        : fromLow < fromHigh ? lower : upper;
      handle.value = value;
      handle.focus();
      handle.dispatchEvent(new Event("input"));
    });
    reset();
    return { lower, reset, values: () => [lower.valueAsNumber, upper.valueAsNumber],
      active: () => lower.valueAsNumber > 0 || upper.valueAsNumber < maximum };
  }

  function update() {
    const term = search.value.trim().toLocaleLowerCase();
    const [minTotal, maxTotal] = totalRange.values();
    const [minPortfolio, maxPortfolio] = portfolioRange.values();
    citationReset.disabled = !totalRange.active() && !portfolioRange.active();
    matches = publications.filter(paper => {
      const portfolioCount = citing.get(paper.id).length;
      const totalMatches = paper.citations === null ? !totalRange.active()
        : paper.citations >= minTotal && paper.citations <= maxTotal;
      return enabledTypes.has(paper.kind) && totalMatches &&
        portfolioCount >= minPortfolio && portfolioCount <= maxPortfolio &&
        `${paper.title} ${paper.authors} ${paper.year} ${paper.venue} ${paper.keywords} ${paper.format}`.toLocaleLowerCase().includes(term);
    });
    const highlight = selected !== null && matches.some(paper => paper.id === selected);
    if (!highlight) focused = false;
    const adjacent = new Set(highlight ? [selected, ...byId.get(selected).refs, ...citing.get(selected)] : []);
    visibleIds = new Set(matches.filter(paper => !focused || adjacent.has(paper.id)).map(paper => paper.id));
    for (const [id, node] of nodeElements) {
      node.toggleAttribute("hidden", !visibleIds.has(id));
      node.classList.toggle("selected", id === selected);
      node.classList.toggle("muted", highlight && !adjacent.has(id));
      node.setAttribute("aria-pressed", String(id === selected));
    }
    for (const [id, label] of hubLabelElements) {
      label.toggleAttribute("hidden", !visibleIds.has(id) || (highlight && !adjacent.has(id)));
    }
    let visibleLinks = 0;
    for (const edge of citationLinks) {
      const visible = visibleIds.has(edge.source) && visibleIds.has(edge.target);
      const active = selected === edge.source || selected === edge.target;
      if (visible) visibleLinks++;
      edge.element.toggleAttribute("hidden", !visible);
      edge.element.classList.toggle("active", active);
      edge.element.classList.toggle("muted", highlight && !active);
      edge.element.setAttribute("marker-end", active ? "url(#arrow-active)" : "url(#arrow)");
    }
    if (!visibleIds.has(tabStop)) moveTabStop(visibleIds.has(selected) ? selected : visibleIds.values().next().value ?? null);
    for (const [key, button] of filterButtons) button.setAttribute("aria-pressed", String(enabledTypes.has(key)));
    const empty = root.querySelector("#empty-graph");
    empty.hidden = visibleIds.size > 0;
    root.querySelector("#visible-count").textContent = `${visibleIds.size} of ${publications.length} publications · ${visibleLinks} links`;
    tooltip.hidden = true;
    renderSidebar();
  }

  function selectPaper(id, fromSidebar = false) {
    selected = id;
    if (id !== null && matches.some(paper => paper.id === id)) {
      panToPaper(id);
      moveTabStop(id);
    }
    update();
    if (fromSidebar) sidebar.querySelector(".paper-title, .summary-title")?.focus();
  }

  function paperList(papers, scroll = false) {
    const list = html("ul", `paper-list${scroll ? " scroll" : ""}`);
    for (const paper of papers) {
      const item = html("li");
      const button = html("button");
      button.type = "button";
      button.append(dot(paper.kind), document.createTextNode(paper.title),
        html("small", "", `${paper.year} · ${paper.format} · ${citationText(paper)}`));
      button.addEventListener("click", () => selectPaper(paper.id, true));
      item.append(button);
      list.append(item);
    }
    return list;
  }

  function relatedList(label, ids, emptyText, key, openByDefault) {
    const group = html("details");
    group.id = key;
    group.open = sidebar.querySelector(`#${key}`)?.open ?? openByDefault;
    group.append(html("summary", "", `${label} (${ids.length})`));
    const ordered = ids.map(id => byId.get(id)).sort((a, b) => b.year - a.year || compareCitations(a, b));
    group.append(ids.length ? paperList(ordered, ids.length > 6) : html("p", "details-empty", emptyText));
    return group;
  }

  const bibtexUrls = new Map();

  function bibtexUrl(paper) {
    if (!bibtexUrls.has(paper.id)) {
      bibtexUrls.set(paper.id, URL.createObjectURL(new Blob([paper.bibtex], { type: "application/x-bibtex;charset=utf-8" })));
    }
    return bibtexUrls.get(paper.id);
  }

  function renderSidebar() {
    sidebar.setAttribute("aria-label", selected === null ? "Publication search results" : "Publication card");
    if (selected === null) {
      const browsing = search.value.trim() || enabledTypes.size !== types.length || !citationReset.disabled;
      const summary = !maxRank ? "Recent publications" : hasTotals ? "Most cited publications" : "Most cited in this portfolio";
      const heading = html("h2", "summary-title", browsing ? "Matching publications" : summary);
      heading.tabIndex = -1;
      const intro = html("p", "panel-intro", browsing
        ? `${matches.length} results. Select a title to see its citation links.`
        : "Select a paper to see what it cites and which later papers cite it.");
      const results = browsing ? [...matches].sort(compareCitations) : mostCited.slice(0, 6);
      sidebar.replaceChildren(heading, intro, html("hr"), paperList(results, browsing));
      return;
    }
    const paper = byId.get(selected);
    const related = citing.get(selected);
    const kind = html("div", "detail-kind");
    kind.append(dot(paper.kind), document.createTextNode(paper.kind === "Minor" ? `Minor · ${paper.format}` : paper.format));
    const clear = html("button", "control", "Clear selection");
    clear.type = "button";
    clear.addEventListener("click", () => selectPaper(null, true));
    const top = html("div", "detail-top");
    top.append(kind, clear);
    const title = html("h2", "paper-title", paper.title);
    title.tabIndex = -1;
    const metadata = html("p", "paper-meta", [paper.authors, paper.year, paper.venue, paper.pages === undefined ? "" : `${paper.pages} pages`].filter(Boolean).join(" · "));
    if (clusterToggle.checked) {
      metadata.append(document.createTextNode(` · ${clusterGroups[clusterByPaper.get(paper.id)].label}`));
    }
    const counts = html("dl", "counts");
    for (const [label, count] of [["Total citations", paper.citations], ["Cited here by", related.length], ["References here", paper.refs.length]]) {
      const group = html("div");
      group.append(html("dt", "", label), html("dd", "", count === null ? "Not recorded" : number.format(count)));
      counts.append(group);
    }
    const actions = html("div", "actions");
    const bibtex = html("a", "control primary", "Download BibTeX");
    bibtex.href = bibtexUrl(paper);
    bibtex.download = `${paper.download_stem}.bibtex`;
    const pdf = html("a", "control primary", "Download PDF");
    const focus = html("button", "control", focused ? "Show all matches" : "Show direct links");
    focus.type = "button";
    focus.id = "focus-links";
    focus.disabled = !visibleIds.has(selected);
    focus.setAttribute("aria-pressed", String(focused));
    focus.addEventListener("click", () => {
      focused = !focused;
      if (focused) setZoom(1);
      update();
      root.querySelector("#focus-links").focus();
    });
    actions.append(bibtex);
    if (paper.pdf_url) {
      pdf.href = paper.pdf_url;
      pdf.download = `${paper.download_stem}.pdf`;
      pdf.target = "_blank";
      pdf.rel = "noopener noreferrer";
      actions.append(pdf);
    }
    actions.append(focus);
    const references = relatedList("References in this portfolio", paper.refs, "This paper has no references within the portfolio.", "paper-references", true);
    const citedBy = relatedList("Papers citing this one", related, "No paper in the portfolio cites this publication.", "paper-citing", true);
    const outside = focus.disabled ? [html("p", "details-empty", "This publication is outside the current filters.")] : [];
    sidebar.replaceChildren(top, title, metadata, counts, ...outside, actions, references, citedBy);
  }

  function setView() {
    const w = width / zoom;
    const h = height / zoom;
    viewX = Math.max(0, Math.min(width - w, viewX));
    viewY = Math.max(0, Math.min(height - h, viewY));
    graph.setAttribute("viewBox", `${viewX} ${viewY} ${w} ${h}`);
    graph.classList.toggle("zoomed", zoom > 1);
    root.querySelector("#zoom-out").disabled = zoom === 1;
    root.querySelector("#zoom-in").disabled = zoom >= 3;
    tooltip.hidden = true;
  }

  function setZoom(next) {
    const centerX = viewX + width / zoom / 2;
    const centerY = viewY + height / zoom / 2;
    zoom = Math.max(1, Math.min(3, next));
    viewX = centerX - width / zoom / 2;
    viewY = centerY - height / zoom / 2;
    setView();
  }

  function panToPaper(id) {
    const { x, y } = positions.get(id);
    if (zoom > 1 && (x < viewX + 25 || x > viewX + width / zoom - 25 ||
                    y < viewY + 25 || y > viewY + height / zoom - 25)) {
      viewX = x - width / zoom / 2;
      viewY = y - height / zoom / 2;
      setView();
    }
    const scroller = graph.parentElement;
    if (scroller.scrollWidth > scroller.clientWidth) {
      const px = (x - viewX) * zoom / width * graph.clientWidth;
      if (px < scroller.scrollLeft + 20 || px > scroller.scrollLeft + scroller.clientWidth - 20) {
        scroller.scrollLeft = px - scroller.clientWidth / 2;
      }
    }
  }

  function svgPoint(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(graph.getScreenCTM().inverse());
  }

  graph.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    suppressClick = false;
    const node = event.target.closest(".node");
    if (!node && zoom === 1) return;
    const paperId = node ? Number(node.dataset.id) : null;
    const point = svgPoint(event);
    const origin = paperId === null ? { x: viewX, y: viewY } : positions.get(paperId);
    drag = {
      pointerId: event.pointerId, paperId, clientX: event.clientX, clientY: event.clientY,
      startX: point.x, startY: point.y, originX: origin.x, originY: origin.y,
      scale: width / (zoom * graph.clientWidth), started: false
    };
  });
  graph.addEventListener("pointermove", event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 5) return;
      drag.started = true;
      graph.setPointerCapture(event.pointerId);
      if (drag.paperId !== null) nodes.append(nodeElements.get(drag.paperId));
      graph.classList.add("dragging");
      tooltip.hidden = true;
    }
    if (drag.paperId !== null) {
      const point = svgPoint(event);
      moveNode(drag.paperId, drag.originX + point.x - drag.startX, drag.originY + point.y - drag.startY);
    } else {
      viewX = drag.originX - (event.clientX - drag.clientX) * drag.scale;
      viewY = drag.originY - (event.clientY - drag.clientY) * drag.scale;
      setView();
    }
  });
  function endDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.type === "lostpointercapture" && event.target !== graph) return;
    suppressClick = drag.started;
    drag = null;
    graph.classList.remove("dragging");
  }
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    window.addEventListener(eventName, endDrag, { signal: listeners.signal });
  }

  root.querySelector("#zoom-in").addEventListener("click", () => setZoom(zoom * 1.35));
  root.querySelector("#zoom-out").addEventListener("click", () => setZoom(zoom / 1.35 < 1.02 ? 1 : zoom / 1.35));
  root.querySelector("#reset").addEventListener("click", () => {
    setZoom(1);
    graph.parentElement.scrollLeft = 0;
  });
  function applyLayout() {
    placeNodes();
    for (const paper of publications) {
      positionNode(paper.id);
      nodes.append(nodeElements.get(paper.id));
    }
    for (const edge of citationLinks) positionLink(edge);
    setZoom(1);
    graph.parentElement.scrollLeft = 0;
    if (selected !== null) renderSidebar();
  }
  layoutReset.addEventListener("click", () => {
    applyLayout();
    root.querySelector("#reset").focus();
  });
  for (const control of [timelineToggle, clusterToggle, clusterAlgorithm, clusterCount]) {
    control.addEventListener("change", applyLayout);
  }
  clusterCount.addEventListener("input", () => { clusterCountOutput.value = clusterCount.value; });
  search.addEventListener("input", () => {
    selected = null;
    focused = false;
    update();
  });
  citationReset.addEventListener("click", () => {
    totalRange.reset();
    portfolioRange.reset();
    update();
    (maxCitations ? totalRange : portfolioRange).lower.focus();
  });
  const title = settings.title?.trim() || "Research publication map";
  root.querySelector("#map-title").textContent = title;
  root.querySelector("#map-subtitle").textContent = settings.subtitle ??
    (firstYear === lastYear ? String(firstYear) : `Publications from ${firstYear} to ${lastYear}`);
  const provenance = [settings.citation_source, settings.citation_as_of].filter(Boolean).join(" · ");
  if (hasTotals && provenance) {
    const note = root.querySelector("#citation-source");
    note.textContent = `Total citation counts · ${provenance}`;
    note.hidden = false;
  }
  root.querySelector("#corpus-total").textContent = number.format(publications.length);
  root.querySelector("#edge-total").textContent = number.format(citationLinks.length);
  placeNodes();
  renderNetwork();
  setView();
  update();

  return () => {
    listeners.abort();
    for (const url of bibtexUrls.values()) URL.revokeObjectURL(url);
  };
}
