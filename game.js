(() => {
  'use strict';

  // --- Constants ---
  // Exposed galaxy generation & atmosphere configuration
  const GALAXY_CONFIG = {
    swirlStrength: 0.48,       // logarithmic angular swirl applied to node positions
    asymmetryX: 1.12,          // heavier lobe stretch on the negative-X side
    jitter: 0.72,              // spacing variance (higher = more irregular clustering)
    coreMinSpacing: 28,        // prevents tight pinched inner tessellation
    edgeLengthClamp: 350,      // max Gabriel candidate edge length
    gabrielExtraRatio: 0.40,   // stronger pruning for real outer tendrils & voids
    knnOverlayChance: 0.24,    // chance to add a skewed overlapping triangle edge
    spurRate: 0.15,            // fraction of outer degree-1 leaves left as wispy spurs
    coreOffset: { x: -135, y: -78 }, // blended inside the dense inner web
    fogOctaves: 3,             // layered soft cloud puff scales
    fogFalloff: 1.45,          // outer nebula alpha feather exponent
    fringeCutoffRatio: 0.72,   // start thinning outer triangulation past this ratio
  };

  const BUILDING_COSTS = {
    artillery: 4000,
    shipyard: 2000,
    tradepost: 1800,
    warpgate: 10000, // dynamic: 5x shipyard for first 2, 10x after
    research: 3000,
    beacon: 3500,
    shield: 6000,
    exchange: 8500,
    foundry: 14000,
    citadel: 22000,
  };
  const WARP_BUILD_TIME = 25; // seconds to construct a Warp Gate

  const ARTILLERY_RANGE = 250; // Ly (world units)
  const ARTILLERY_DPS = 12;
  const SHIP_SPEED = 10; // slow, deliberate grand strategy pacing
  const MILITRADE_COST_PER_SHIP = 15; // credits per ship converted
  const MILITRADE_DEFENSE_MULT = 2.0; // 2x bonus when defending trade convoys
  const TRIBE_SHIP_CAP = 60;
  const WARP_SPEED_MULT = 3.2;
  const CONVOY_SPEED = 5.2; // slower so Militrade can intercept & defend
  const MAX_CONVOYS_PER_POST = 2; // max active outbound convoys per Trade Post
  const UPKEEP = {
    shipyard: 2.5,
    artillery: 4.0,
    warpgate: 10.0,
    research: 3.5,
    beacon: 2.0,
    shield: 4.0,
    exchange: 3.0,
    foundry: 8.0,
    citadel: 12.0,
  };
  const CAPITAL_PROD = 1.4;
  const NORMAL_PROD = 0.28;
  const TRIBE_PROD = 0.08; // severely nerfed tribe production
  const SHIPYARD_BONUS = 0.55;
  const TRADEPOST_BASE_INCOME = 6; // modest passive; convoys drive real wealth
  const INTEREST_RATE = 0.0025; // 0.25% / sec on treasury, capped
  const INTEREST_CAP = 35; // max interest credits / sec
  const SUPPLY_INTERVAL = 4.5; // seconds

  const EMPIRE_NAMES = [
    'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot',
    'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima',
  ];

  const ETHIC_KEYS = ['militarist', 'mercantile', 'defensive', 'expansionist', 'technocrat'];
  const ETHICS = {
    militarist:   { label: 'Militarist',   tag: 'MIL', prodMult: 1.2, attackMult: 1.15, defenseMult: 1.0,  convoyMult: 0.8,  convoyCapBonus: 0, speedMult: 1.0,  artilleryMult: 1.0, bountyMult: 1.0,  upkeepMult: 1.0,  warpTimeMult: 1.0, warpCostMult: 1.0 },
    mercantile:   { label: 'Mercantile',   tag: 'MER', prodMult: 0.9, attackMult: 1.0,  defenseMult: 1.0,  convoyMult: 1.35, convoyCapBonus: 4, speedMult: 1.0,  artilleryMult: 1.0, bountyMult: 1.0,  upkeepMult: 1.0,  warpTimeMult: 1.0, warpCostMult: 1.0 },
    defensive:    { label: 'Defensive',    tag: 'DEF', prodMult: 1.0, attackMult: 1.0,  defenseMult: 1.25, convoyMult: 1.0,  convoyCapBonus: 0, speedMult: 0.85, artilleryMult: 1.2, bountyMult: 1.0,  upkeepMult: 1.0,  warpTimeMult: 1.0, warpCostMult: 1.0 },
    expansionist: { label: 'Expansionist', tag: 'EXP', prodMult: 1.0, attackMult: 1.0,  defenseMult: 1.0,  convoyMult: 1.0,  convoyCapBonus: 0, speedMult: 1.0,  artilleryMult: 1.0, bountyMult: 1.25, upkeepMult: 1.25, warpTimeMult: 1.0, warpCostMult: 1.0 },
    technocrat:   { label: 'Technocrat',   tag: 'TEC', prodMult: 1.0, attackMult: 1.0,  defenseMult: 1.0,  convoyMult: 1.0,  convoyCapBonus: 0, speedMult: 1.0,  artilleryMult: 1.0, bountyMult: 0.85, upkeepMult: 1.0,  warpTimeMult: 0.7, warpCostMult: 0.8 },
  };
  function getEthic(empireId) {
    const key = empires[empireId]?.ethic || 'militarist';
    return ETHICS[key] || ETHICS.militarist;
  }

  const TECH_TREE = {
    military: {
      name: 'Military',
      color: '#f87171',
      tiers: [
        { id: 'mil1', name: 'Hardened Hulls',     cost: 8000,   time: 90,  desc: '+12% fleet attack & defense' },
        { id: 'mil2', name: 'Long-Range Optics',  cost: 18000,  time: 150, desc: 'Artillery +60 Ly range & +25% DPS' },
        { id: 'mil3', name: 'Privateer Charters', cost: 35000,  time: 240, desc: 'Militrade +35% raid & 2.5× defense' },
        { id: 'mil4', name: 'Twin Batteries',     cost: 65000,  time: 360, desc: 'Artillery hits 2 targets & +30% DPS' },
        { id: 'mil5', name: 'Grand Armada',       cost: 110000, time: 520, desc: '+25% ship prod & 1.25× combat power' },
      ],
    },
    logistics: {
      name: 'Logistics',
      color: '#38bdf8',
      tiers: [
        { id: 'log1', name: 'Thruster Tuning',   cost: 8000,   time: 90,  desc: '+25% fleet & convoy speed' },
        { id: 'log2', name: 'Trade Syndicates',  cost: 18000,  time: 150, desc: '+1 convoy/post & +20% payout' },
        { id: 'log3', name: 'Slipstream Lanes',  cost: 35000,  time: 240, desc: '+30% fleet speed & -25% supply delay' },
        { id: 'log4', name: 'Grand Charters',    cost: 65000,  time: 360, desc: '+40% convoy payout & +1 convoy/post' },
        { id: 'log5', name: 'Warp Logistics',    cost: 110000, time: 520, desc: '-50% Warp Gate cost, time & upkeep' },
      ],
    },
    industry: {
      name: 'Industry',
      color: '#f4c44e',
      tiers: [
        { id: 'ind1', name: 'Standardized Parts',  cost: 8000,   time: 90,  desc: '-12% all building base costs' },
        { id: 'ind2', name: 'Bulk Contracts',      cost: 18000,  time: 150, desc: '-20% building cost scaling' },
        { id: 'ind3', name: 'Lean Administration', cost: 35000,  time: 240, desc: '-25% upkeep on all buildings' },
        { id: 'ind4', name: 'Deep Integration',    cost: 65000,  time: 360, desc: '-25% scaling & -20% upkeep' },
        { id: 'ind5', name: 'Industrial Hegemony', cost: 110000, time: 520, desc: '-30% all building costs & upkeep' },
      ],
    },
    innovation: {
      name: 'Innovation',
      color: '#c084fc',
      tiers: [
        { id: 'inn1', name: 'Relay Beacon',     cost: 8000,   time: 90,  desc: 'Unlocks Beacon (sensor range + speed)' },
        { id: 'inn2', name: 'Shield Generator', cost: 18000,  time: 150, desc: 'Unlocks Shield (artillery DR & defense)' },
        { id: 'inn3', name: 'Banking Exchange', cost: 35000,  time: 240, desc: 'Unlocks Exchange (+interest cap & trade)' },
        { id: 'inn4', name: 'Ship Foundry',     cost: 65000,  time: 360, desc: 'Unlocks Foundry (+1.2/s; future ship types)' },
        { id: 'inn5', name: 'Citadel Yard',     cost: 110000, time: 520, desc: 'Unlocks Citadel (fortress; future ship types)' },
      ],
    },
  };

  function hasTech(empireId, techId) {
    return Boolean(empires[empireId]?.techs?.[techId]);
  }

  function getTechBuildingCostMult(empireId) {
    let m = 1.0;
    if (hasTech(empireId, 'ind1')) m *= 0.88;
    if (hasTech(empireId, 'ind4')) m *= 0.80;
    return m;
  }

  function getTechUpkeepMult(empireId) {
    let m = 1.0;
    if (hasTech(empireId, 'ind3')) m *= 0.75;
    if (hasTech(empireId, 'ind5')) m *= 0.70;
    return m;
  }

  function getTechShipyardBonus(empireId) {
    let b = 0;
    if (hasTech(empireId, 'ind2')) b += 0.35;
    if (hasTech(empireId, 'ind4')) b += 0.50;
    return b;
  }

  const EMPIRE_COLORS = [
    '#ff2a2a', // Alpha (player - red, matches screenshot)
    '#38bdf8', // Bravo
    '#4ade80', // Charlie
    '#facc15', // Delta
    '#c084fc', // Echo
    '#fb923c', // Foxtrot
    '#f472b6', // Golf
    '#2dd4bf', // Hotel
    '#a3e635', // India
    '#818cf8', // Juliet
    '#f87171', // Kilo
    '#e879f9', // Lima
  ];

  const STAR_SYLLABLES_A = [
    'Bel', 'Vaz', 'Age', 'Rar', 'Sher', 'Al', 'Den', 'Rig', 'Veg', 'Sol',
    'Sir', 'Pol', 'Ant', 'Pro', 'Cap', 'Bet', 'Arc', 'Spi', 'Alt', 'Can',
    'Kas', 'Mir', 'Zor', 'Kael', 'Nyx', 'Oph', 'Lyr', 'Vel', 'Thal', 'Cyg',
  ];
  const STAR_SYLLABLES_B = [
    'zagor', 'a', 'mem', 'ity', 'atan', 'ph', 'eb', 'el', 'ar', 'is',
    'on', 'us', 'ix', 'ra', 'ia', 'en', 'or', 'um', 'ak', 'os',
    'ion', 'ara', 'eth', 'yx', 'ul', 'an', 'es', 'ir', 'ok', 'in',
  ];

  // --- DOM Elements ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const startOverlay = document.getElementById('startOverlay');
  const systemCountSlider = document.getElementById('systemCountSlider');
  const systemCountLabel = document.getElementById('systemCountLabel');
  const difficultySelect = document.getElementById('difficultySelect');
  const ethicSelect = document.getElementById('ethicSelect');
  const startBtn = document.getElementById('startBtn');
  const continueBtn = document.getElementById('continueBtn');

  const topHud = document.getElementById('topHud');
  const timerText = document.getElementById('timerText');
  const statusText = document.getElementById('statusText');
  const sendAmountBox = document.getElementById('sendAmountBox');
  const sendAmountValue = document.getElementById('sendAmountValue');

  const buildingsPanel = document.getElementById('buildingsPanel');
  const buildButtons = Array.from(document.querySelectorAll('.build-btn[data-building]'));
  const militradeBtn = document.getElementById('militradeBtn');
  const bottomBar = document.getElementById('bottomBar');
  const surrenderBtn = document.getElementById('surrenderBtn');
  const capitalBtn = document.getElementById('capitalBtn');
  const techBtn = document.getElementById('techBtn');
  const helpBtn = document.getElementById('helpBtn');
  const techOverlay = document.getElementById('techOverlay');
  const techGrid = document.getElementById('techGrid');
  const techStatusText = document.getElementById('techStatusText');

  const rightHud = document.getElementById('rightHud');
  const leaderboardEl = document.getElementById('leaderboard');
  const statSystems = document.getElementById('statSystems');
  const statEthic = document.getElementById('statEthic');
  const statShips = document.getElementById('statShips');
  const statProd = document.getElementById('statProd');
  const statCredits = document.getElementById('statCredits');
  const statIncome = document.getElementById('statIncome');
  const statUpkeep = document.getElementById('statUpkeep');

  const helpOverlay = document.getElementById('helpOverlay');
  const endOverlay = document.getElementById('endOverlay');
  const endTitle = document.getElementById('endTitle');
  const endSubtitle = document.getElementById('endSubtitle');
  const restartBtn = document.getElementById('restartBtn');
  const toastEl = document.getElementById('toast');

  // --- Game State ---
  let width = 0;
  let height = 0;
  let dpr = 1;

  let systems = [];
  let lanes = []; // { a, b, dist }
  let empires = [];
  let tribes = []; // severely nerfed neutral-ish factions for early absorption & buffering
  let fleets = []; // { id, empireId, fromId, toId, path, pathIdx, ships, progress, speed, dist, isWarp }
  let convoys = []; // { empireId, fromId, toId, value, progress, speed, dist }
  let beams = []; // artillery visual beams { x1, y1, x2, y2, color, life }
  let popups = []; // floating credit popups { x, y, text, life, maxLife }
  let warpFlashes = []; // { x, y, life, maxLife }
  let bokeh = []; // soft nebula circles

  let gameRunning = false;
  let choosingSpawn = false;
  let gameOver = false;
  let elapsed = 0;
  let difficulty = 'normal';
  let lastTime = 0;
  let uiAccum = 0;
  let saveAccum = 0;
  let toastTimer = 0;
  let nextFleetId = 1;

  // Camera
  const cam = { x: 0, y: 0, zoom: 1.0 };
  const keys = new Set();

  // Selection & Input
  const selectedIds = new Set();
  let hoveredId = -1;
  let mouseX = 0;
  let mouseY = 0;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  let isBoxSelecting = false;
  let boxStartX = 0;
  let boxStartY = 0;
  let boxEndX = 0;
  let boxEndY = 0;

  // Typed ship send amount & % slider (T/G adjust %)
  let typedSendDigits = '';
  let sendPercent = 50;

  // --- Helpers ---
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function screenToWorld(sx, sy) {
    return {
      x: (sx - width / 2) / cam.zoom + cam.x,
      y: (sy - height / 2) / cam.zoom + cam.y,
    };
  }

  function worldToScreen(wx, wy) {
    return {
      x: (wx - cam.x) * cam.zoom + width / 2,
      y: (wy - cam.y) * cam.zoom + height / 2,
    };
  }

  function showToast(msg, duration = 2.0) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    toastTimer = duration;
  }

  function randomStarName(used) {
    for (let i = 0; i < 40; i++) {
      const a = STAR_SYLLABLES_A[Math.floor(Math.random() * STAR_SYLLABLES_A.length)];
      const b = STAR_SYLLABLES_B[Math.floor(Math.random() * STAR_SYLLABLES_B.length)];
      const name = a + b;
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
    return 'S-' + (used.size + 1);
  }

  function dist2(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  // --- Galaxy Generation ---
  function generateGalaxy(count) {
    systems = [];
    lanes = [];
    fleets = [];
    convoys = [];
    beams = [];
    popups = [];
    warpFlashes = [];
    bokeh = [];
    selectedIds.clear();
    hoveredId = -1;
    typedSendDigits = '';
    sendPercent = 50;

    const usedNames = new Set();
    const minSpacing = 48;
    const minSpacing2 = minSpacing * minSpacing;
    const maxRadius = 1150;

    // Mottled nebula clouds: dense bright ridges along the spiral arms, dark voids between them
    for (let i = 0; i < 260; i++) {
      const r = Math.pow(Math.random(), 1.45) * maxRadius * 0.95;
      const arm = Math.floor(Math.random() * 3);
      const theta = (arm / 3) * Math.PI * 2 + r * 0.0021 + (Math.random() - 0.5) * 1.1;
      const core = 1 - Math.min(1, r / (maxRadius * 0.9));
      bokeh.push({
        x: Math.cos(theta) * r * 1.06 + (Math.random() - 0.5) * 120,
        y: Math.sin(theta) * r * 0.96 + (Math.random() - 0.5) * 120,
        r: 70 + Math.random() * 150,
        alpha: (0.15 + core * 0.55) * (Math.random() < 0.35 ? 0.25 : 1.0),
      });
    }

    // Place star systems with smoother core-to-rim falloff, local clustering, and natural voids
    const arms = 3;
    let attempts = 0;
    while (systems.length < count && attempts < count * 40) {
      attempts++;
      const t = Math.pow(Math.random(), 1.38); // smoother gradient across mid-ring
      const r = 28 + t * maxRadius * 1.24;
      const arm = Math.floor(Math.random() * arms);
      const baseAngle = (arm / arms) * Math.PI * 2;
      const spiralTwist = r * 0.0022;
      const angularJitter = (Math.random() - 0.5) * (1.7 + t * 2.2);
      const theta = baseAngle + spiralTwist + angularJitter;

      const x = Math.cos(theta) * r * 1.06 + (Math.random() - 0.5) * (42 + t * 195);
      const y = Math.sin(theta) * r * 0.96 + (Math.random() - 0.5) * (42 + t * 180);

      // Smoother spacing ramp with higher core floor (prevents pinched inner-cell seam)
      const jitter = 0.72 + Math.random() * 0.56;
      const localMin = (30 + Math.pow(t, 1.05) * 76) * jitter;
      const localMin2 = localMin * localMin;

      let ok = true;
      for (let i = 0; i < systems.length; i++) {
        if (dist2(x, y, systems[i].x, systems[i].y) < localMin2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      systems.push({
        id: systems.length,
        name: randomStarName(usedNames),
        x,
        y,
        owner: -1, // -1 neutral
        tribeId: -1, // >= 0 if owned by a tribe
        isCapital: false,
        ships: 40, // harder to pierce neutral garrisons
        militradeDocked: 0,
        neighbors: [],
        buildings: {
          artillery: false,
          shipyard: false,
          tradepost: false,
          warpgate: false,
          research: false,
        },
        warpgateBuildTimer: 0, // > 0 while constructing
        supplyTo: -1,
        supplyTimer: 0,
        artilleryCooldown: 0,
        convoyTimer: 0,
      });
    }

    // Gentle logarithmic swirl warp + asymmetric upper-left core offset
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      const r = Math.hypot(s.x, s.y);
      const ang = Math.atan2(s.y, s.x) + Math.log(1 + r / 170) * GALAXY_CONFIG.swirlStrength;
      const stretch = s.x < 0 ? GALAXY_CONFIG.asymmetryX : 0.96;
      s.x = Math.cos(ang) * r * stretch + GALAXY_CONFIG.coreOffset.x * 0.45;
      s.y = Math.sin(ang) * r + GALAXY_CONFIG.coreOffset.y * 0.45;
    }

    // Build sparse chokepoint-rich graph: MST + Gabriel extras + skewed k-NN overlay
    const edgeSet = new Set();
    function addEdge(a, b) {
      if (a === b) return;
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = lo * 10000 + hi;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      const d = Math.hypot(systems[a].x - systems[b].x, systems[a].y - systems[b].y);
      lanes.push({ a: lo, b: hi, dist: d });
      systems[lo].neighbors.push(hi);
      systems[hi].neighbors.push(lo);
    }

    const candidates = [];
    for (let i = 0; i < systems.length; i++) {
      const a = systems[i];
      for (let j = i + 1; j < systems.length; j++) {
        const b = systems[j];
        const ab2 = dist2(a.x, a.y, b.x, b.y);
        if (ab2 > GALAXY_CONFIG.edgeLengthClamp * GALAXY_CONFIG.edgeLengthClamp) continue;
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const rad2 = ab2 * 0.25;
        let blocked = false;
        for (let k = 0; k < systems.length; k++) {
          if (k === i || k === j) continue;
          if (dist2(mx, my, systems[k].x, systems[k].y) < rad2) {
            blocked = true;
            break;
          }
        }
        if (!blocked) candidates.push({ a: i, b: j, d2: ab2 });
      }
    }
    candidates.sort((u, v) => u.d2 - v.d2);

    // Union-Find for MST (guarantees connectivity with minimal edges -> real chokepoints!)
    const uf = Int32Array.from({ length: systems.length }, (_, i) => i);
    const find = (x) => (uf[x] === x ? x : (uf[x] = find(uf[x])));
    const extraEdges = [];
    for (const c of candidates) {
      const ra = find(c.a);
      const rb = find(c.b);
      if (ra !== rb) {
        uf[ra] = rb;
        addEdge(c.a, c.b);
      } else {
        extraEdges.push(c);
      }
    }
    // Add Gabriel extras (thinned at the very outer fringe for wispy lanes) + skewed k-NN overlay
    const keepExtras = Math.floor(extraEdges.length * GALAXY_CONFIG.gabrielExtraRatio);
    for (let i = 0; i < keepExtras; i++) {
      const e = extraEdges[Math.floor((i / keepExtras) * extraEdges.length)];
      const mr = Math.hypot((systems[e.a].x + systems[e.b].x) * 0.5, (systems[e.a].y + systems[e.b].y) * 0.5);
      if (mr > maxRadius * GALAXY_CONFIG.fringeCutoffRatio && Math.random() < 0.45) continue;
      addEdge(e.a, e.b);
    }
    for (let i = 0; i < systems.length; i++) {
      if (Math.random() > GALAXY_CONFIG.knnOverlayChance) continue;
      let bestJ = -1;
      let bestD2 = 240 * 240;
      for (let j = 0; j < systems.length; j++) {
        if (i === j || systems[i].neighbors.includes(j)) continue;
        const d2 = dist2(systems[i].x, systems[i].y, systems[j].x, systems[j].y);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestJ = j;
        }
      }
      if (bestJ >= 0) addEdge(i, bestJ);
    }
    // Tie off most dangling degree-1 rim nodes, leaving GALAXY_CONFIG.spurRate as wispy spurs
    for (let i = 0; i < systems.length; i++) {
      if (systems[i].neighbors.length > 1 || Math.random() < GALAXY_CONFIG.spurRate) continue;
      let bestJ = -1;
      let bestD2 = 420 * 420;
      for (let j = 0; j < systems.length; j++) {
        if (i === j || systems[i].neighbors.includes(j)) continue;
        const d2 = dist2(systems[i].x, systems[i].y, systems[j].x, systems[j].y);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestJ = j;
        }
      }
      if (bestJ >= 0) addEdge(i, bestJ);
    }

    // Ensure full connectivity using BFS components
    const visited = new Uint8Array(systems.length);
    const components = [];
    for (let i = 0; i < systems.length; i++) {
      if (visited[i]) continue;
      const comp = [];
      const queue = [i];
      visited[i] = 1;
      while (queue.length) {
        const u = queue.pop();
        comp.push(u);
        for (const v of systems[u].neighbors) {
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }
      components.push(comp);
    }

    for (let c = 1; c < components.length; c++) {
      let bestA = components[0][0];
      let bestB = components[c][0];
      let bestD2 = Infinity;
      for (const a of components[0]) {
        for (const b of components[c]) {
          const d2 = dist2(systems[a].x, systems[a].y, systems[b].x, systems[b].y);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestA = a;
            bestB = b;
          }
        }
      }
      addEdge(bestA, bestB);
      components[0].push(...components[c]);
    }

    // Create 12 empires (Alpha = player) with Ethics
    empires = EMPIRE_NAMES.map((name, id) => ({
      id,
      name,
      color: EMPIRE_COLORS[id],
      isPlayer: id === 0,
      ethic: id === 0 ? (ethicSelect?.value || 'militarist') : ETHIC_KEYS[Math.floor(Math.random() * ETHIC_KEYS.length)],
      techs: {},
      activeTech: null, // { id, path, tier, name, timer, total }
      alive: true,
      capitalId: -1,
      credits: id === 0 ? 1000 : 800,
      lastIncome: 0,
      aiTimer: Math.random() * 1.2,
    }));

    // Precompute bounded Voronoi territory cells for Stellaris-style borders
    buildTerritoryCells();

    // Spawn capitals & tribes right away only for background preview; interactive games let player pick
    if (gameRunning && !choosingSpawn) {
      finalizeSpawns(-1);
    }
  }

  // Half-plane clip of a convex polygon with neighbor edge tags
  function clipCellByBisector(verts, sx, sy, ox, oy, neighborId) {
    const mx = (sx + ox) * 0.5;
    const my = (sy + oy) * 0.5;
    const nx = sx - ox;
    const ny = sy - oy;
    const out = [];
    const n = verts.length;
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      const da = (a.x - mx) * nx + (a.y - my) * ny;
      const db = (b.x - mx) * nx + (b.y - my) * ny;
      const aIn = da >= 0;
      const bIn = db >= 0;
      if (aIn && bIn) {
        out.push(b);
      } else if (aIn && !bIn) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, edgeN: neighborId });
      } else if (!aIn && bIn) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, edgeN: a.edgeN });
        out.push(b);
      }
    }
    return out;
  }

  function buildTerritoryCells() {
    const sides = 16;
    const maxR = 105;
    const clipRange2 = (maxR * 2.2) * (maxR * 2.2);
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      let verts = [];
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        verts.push({
          x: s.x + Math.cos(ang) * maxR,
          y: s.y + Math.sin(ang) * maxR,
          edgeN: -1,
        });
      }
      for (let j = 0; j < systems.length; j++) {
        if (i === j) continue;
        const o = systems[j];
        if (dist2(s.x, s.y, o.x, o.y) > clipRange2) continue;
        verts = clipCellByBisector(verts, s.x, s.y, o.x, o.y, j);
        if (verts.length < 3) break;
      }
      s.cell = verts;
    }
  }

  function finalizeSpawns(playerCapitalId) {
    const capitalIds = [];
    if (playerCapitalId >= 0) {
      capitalIds.push(playerCapitalId);
      const pSys = systems[playerCapitalId];
      pSys.owner = 0;
      pSys.isCapital = true;
      pSys.ships = 220;
      empires[0].capitalId = playerCapitalId;
    }

    for (let e = playerCapitalId >= 0 ? 1 : 0; e < empires.length; e++) {
      let bestId = -1;
      let bestScore = -1;
      for (let i = 0; i < systems.length; i++) {
        if (systems[i].isCapital) continue;
        let minD = Infinity;
        for (const cId of capitalIds) {
          const d = Math.hypot(systems[i].x - systems[cId].x, systems[i].y - systems[cId].y);
          if (d < minD) minD = d;
        }
        const r = Math.hypot(systems[i].x, systems[i].y);
        let score;
        if (capitalIds.length === 0) {
          const inLowerRight = systems[i].x > 160 && systems[i].y > 120;
          score = inLowerRight && r > 320 && r < 820 ? systems[i].neighbors.length * 40 + Math.random() * 15 : 0;
        } else {
          score = minD;
        }
        if (score > bestScore) {
          bestScore = score;
          bestId = i;
        }
      }
      capitalIds.push(bestId);
      const sys = systems[bestId];
      sys.owner = e;
      sys.isCapital = true;
      sys.ships = e === 0 ? 220 : 160;
      empires[e].capitalId = bestId;
    }

    // Spawn severely nerfed Tribes (dark non-player color, buffer borders & reward early money)
    tribes = [];
    const tribeCount = Math.max(8, Math.round(systems.length / 26));
    let placedTribes = 0;
    let tAttempts = 0;
    while (placedTribes < tribeCount && tAttempts < tribeCount * 15) {
      tAttempts++;
      const s = systems[Math.floor(Math.random() * systems.length)];
      if (s.owner >= 0 || s.tribeId >= 0) continue;
      if (s.neighbors.some((n) => systems[n].isCapital)) continue;
      const tId = tribes.length;
      tribes.push({ id: tId, alive: true, aiTimer: 4 + Math.random() * 6 });
      s.tribeId = tId;
      s.ships = 22 + Math.floor(Math.random() * 12);
      if (Math.random() < 0.45) {
        const freeN = s.neighbors.find((n) => systems[n].owner < 0 && systems[n].tribeId < 0 && !systems[n].neighbors.some((nn) => systems[nn].isCapital));
        if (freeN !== undefined) {
          systems[freeN].tribeId = tId;
          systems[freeN].ships = 18 + Math.floor(Math.random() * 10);
        }
      }
      placedTribes++;
    }

    // Focus camera on player's capital
    const pCap = systems[empires[0].capitalId];
    cam.x = pCap.x;
    cam.y = pCap.y;
    cam.zoom = 1.05;
    selectedIds.clear();
    selectedIds.add(pCap.id);
  }

  // --- Gameplay Actions ---
  function getSendCount(availableShips) {
    if (availableShips <= 1) return 0;
    if (typedSendDigits.length > 0) {
      const val = parseInt(typedSendDigits, 10);
      if (!isNaN(val) && val > 0) {
        return Math.min(Math.floor(availableShips), val);
      }
    }
    return Math.max(1, Math.floor(availableShips * (sendPercent / 100)));
  }

  // BFS through friendly systems to targetId; owned Warp Gates link directly to each other (Stellaris-style!)
  function findFriendlyPath(startId, targetId, empireId) {
    if (startId === targetId) return null;
    const startSys = systems[startId];
    const targetSys = systems[targetId];
    if (startSys.neighbors.includes(targetId)) return [startId, targetId];
    if (startSys.owner === empireId && startSys.buildings.warpgate && targetSys.owner === empireId && targetSys.buildings.warpgate) {
      return [startId, targetId];
    }

    const visited = new Uint8Array(systems.length);
    const parent = new Int32Array(systems.length).fill(-1);
    const queue = [startId];
    visited[startId] = 1;

    while (queue.length > 0) {
      const u = queue.shift();
      const uSys = systems[u];
      const nextList = uSys.neighbors.slice();
      // Stellaris-style gateway edges between all owned Warp Gates
      if (uSys.owner === empireId && uSys.buildings.warpgate) {
        for (let w = 0; w < systems.length; w++) {
          if (w !== u && systems[w].owner === empireId && systems[w].buildings.warpgate) {
            nextList.push(w);
          }
        }
      }
      for (const v of nextList) {
        if (visited[v]) continue;
        if (v === targetId) {
          const path = [targetId];
          let cur = u;
          while (cur !== -1) {
            path.push(cur);
            cur = parent[cur];
          }
          path.reverse();
          return path;
        }
        if (systems[v].owner === empireId) {
          visited[v] = 1;
          parent[v] = u;
          queue.push(v);
        }
      }
    }
    return null;
  }

  function launchFleet(fromId, toId, count, path = null, isMilitrade = false) {
    const from = systems[fromId];
    const to = systems[toId];
    if (!from || !to || from.owner < 0) return false;
    const hopPath = path || findFriendlyPath(fromId, toId, from.owner);
    if (!hopPath || hopPath.length < 2) return false;

    const pool = isMilitrade ? from.militradeDocked : from.ships;
    const send = Math.min(Math.floor(pool), Math.floor(count));
    if (send <= 0) return false;

    const nextId = hopPath[1];
    const nextSys = systems[nextId];
    if (isMilitrade) from.militradeDocked -= send;
    else from.ships -= send;

    const isWarp = from.buildings.warpgate && nextSys.owner === from.owner && nextSys.buildings.warpgate;
    const dist = Math.hypot(nextSys.x - from.x, nextSys.y - from.y);

    if (isWarp) {
      warpFlashes.push({ x: from.x, y: from.y, life: 0.45, maxLife: 0.45 });
      warpFlashes.push({ x: nextSys.x, y: nextSys.y, life: 0.45, maxLife: 0.45 });
    }

    fleets.push({
      id: nextFleetId++,
      empireId: from.owner,
      fromId,
      toId: nextId,
      path: hopPath,
      pathIdx: 1,
      ships: send,
      progress: isWarp ? 1.0 : 0, // Stellaris-style instant teleport!
      speed: SHIP_SPEED * (isMilitrade ? 1.35 : 1.0),
      dist: Math.max(dist, 1),
      isWarp,
      isMilitrade,
    });
    return true;
  }

  function convertToMilitrade() {
    const emp = empires[0];
    if (!emp || !emp.alive) return;
    let totalConverted = 0;
    for (const sId of selectedIds) {
      const s = systems[sId];
      if (!s || s.owner !== 0 || s.ships < 2) continue;
      const desired = getSendCount(s.ships);
      const affordable = Math.floor(emp.credits / MILITRADE_COST_PER_SHIP);
      const amt = Math.min(desired, affordable, Math.floor(s.ships) - 1);
      if (amt <= 0) continue;
      s.ships -= amt;
      s.militradeDocked += amt;
      emp.credits -= amt * MILITRADE_COST_PER_SHIP;
      totalConverted += amt;
    }
    if (totalConverted > 0) {
      showToast(`Converted ${totalConverted} ships to Militrade (${totalConverted * MILITRADE_COST_PER_SHIP} Cr)`);
    } else {
      showToast(`Need selected owned system(s) & ${MILITRADE_COST_PER_SHIP} Cr/ship`);
    }
  }

  function dispatchMilitradeToHovered() {
    if (hoveredId < 0 || selectedIds.size === 0) return;
    let sent = 0;
    for (const sId of selectedIds) {
      const s = systems[sId];
      if (!s || s.owner !== 0 || s.militradeDocked <= 0 || sId === hoveredId) continue;
      const path = findFriendlyPath(sId, hoveredId, 0);
      if (path && launchFleet(sId, hoveredId, s.militradeDocked, path, true)) sent++;
    }
    if (sent > 0) showToast(`Dispatched Militrade squad(s) to ${systems[hoveredId].name}`);
    else showToast('No docked Militrade or friendly path to target');
  }

  function handleSendToHovered() {
    if (hoveredId < 0 || selectedIds.size === 0) return;
    let sentAny = false;
    for (const sId of selectedIds) {
      const s = systems[sId];
      if (!s || s.owner !== 0) continue;
      if (sId === hoveredId) continue;
      const path = findFriendlyPath(sId, hoveredId, 0);
      if (path) {
        const amt = getSendCount(s.ships);
        if (launchFleet(sId, hoveredId, amt, path)) sentAny = true;
      }
    }
    if (!sentAny) {
      showToast('No friendly path to that system');
    }
  }

  function handleSupplyLine() {
    if (selectedIds.size === 0) return;
    if (hoveredId < 0) {
      let cleared = 0;
      for (const sId of selectedIds) {
        const s = systems[sId];
        if (s && s.owner === 0 && s.supplyTo !== -1) {
          s.supplyTo = -1;
          cleared++;
        }
      }
      if (cleared > 0) showToast(`Cleared ${cleared} supply line${cleared > 1 ? 's' : ''}`);
      return;
    }
    let setCount = 0;
    for (const sId of selectedIds) {
      const s = systems[sId];
      if (s && s.owner === 0 && sId !== hoveredId && findFriendlyPath(sId, hoveredId, 0)) {
        s.supplyTo = hoveredId;
        s.supplyTimer = 0.2;
        setCount++;
      }
    }
    if (setCount > 0) {
      showToast(`Supply line connected to ${systems[hoveredId].name}`);
    } else {
      showToast('No friendly path to that system');
    }
  }

  function getBuildingCost(type, empireId) {
    let count = 0;
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (s.owner !== empireId) continue;
      if (type === 'warpgate') {
        if (s.buildings.warpgate || s.warpgateBuildTimer > 0) count++;
      } else if (s.buildings[type]) {
        count++;
      }
    }
    const techCostMult = getTechBuildingCostMult(empireId);
    if (type === 'warpgate') {
      const shipCost = BUILDING_COSTS.shipyard + count * 500;
      const base = count < 2 ? shipCost * 5 : shipCost * 10;
      const warpTechMult = hasTech(empireId, 'log5') ? 0.5 : 1.0;
      return Math.round(base * getEthic(empireId).warpCostMult * techCostMult * warpTechMult);
    }
    if (type === 'artillery') return Math.round((BUILDING_COSTS.artillery + count * 900) * techCostMult);
    if (type === 'shipyard') return Math.round((BUILDING_COSTS.shipyard + count * 500) * techCostMult);
    if (type === 'tradepost') return Math.round((BUILDING_COSTS.tradepost + count * 900) * techCostMult);
    if (type === 'research') return Math.round((BUILDING_COSTS.research + count * 800) * techCostMult);
    return Math.round(BUILDING_COSTS[type] * techCostMult);
  }

  function getWarpGateCost(empireId) {
    return getBuildingCost('warpgate', empireId);
  }

  function buildOnSelected(type) {
    const emp = empires[0];
    if (!emp || !emp.alive) return;
    const targets = [...selectedIds]
      .map((id) => systems[id])
      .filter((s) => s && s.owner === 0 && !s.buildings[type] && !(type === 'warpgate' && s.warpgateBuildTimer > 0));
    if (targets.length === 0) {
      showToast('Select owned system(s) without this building');
      return;
    }
    let built = 0;
    let spent = 0;
    for (const sys of targets) {
      const cost = getBuildingCost(type, 0);
      if (emp.credits < cost) break;
      emp.credits -= cost;
      spent += cost;
      if (type === 'warpgate') {
        const warpTimeTech = hasTech(0, 'log5') ? 0.5 : 1.0;
        sys.warpgateBuildTimer = WARP_BUILD_TIME * getEthic(0).warpTimeMult * warpTimeTech;
      } else {
        sys.buildings[type] = true;
      }
      built++;
    }
    if (built === 0) {
      const nextCost = type === 'warpgate' ? getWarpGateCost(0) : BUILDING_COSTS[type];
      showToast(`Need ${nextCost} Cr`);
      return;
    }
    const label = type.charAt(0).toUpperCase() + type.slice(1);
    showToast(
      type === 'warpgate'
        ? `Building ${built} Warp Gate${built > 1 ? 's' : ''} (${WARP_BUILD_TIME}s, ${spent} Cr)`
        : built === 1
        ? `Built ${label} at ${targets[0].name}`
        : `Built ${built} ${label}s (${spent} Cr)`
    );
  }

  // --- Fog of War Visibility ---
  function isSystemVisibleToPlayer(sys) {
    if (sys.owner === 0) return true;
    if (sys.isCapital && sys.owner >= 0) return true; // Foreign capitals always visible
    for (const nId of sys.neighbors) {
      if (systems[nId].owner === 0) return true;
    }
    return false;
  }

  // --- AI Logic ---
  function updateAI(dt) {
    const diffConfig = {
      easy: { interval: 2.2, expandMult: 1.35, buildChance: 0.25 },
      normal: { interval: 1.25, expandMult: 1.15, buildChance: 0.45 },
      hard: { interval: 0.65, expandMult: 1.05, buildChance: 0.7 },
    }[difficulty];

    for (let e = 1; e < empires.length; e++) {
      const emp = empires[e];
      if (!emp.alive) continue;
      emp.aiTimer -= dt;
      if (emp.aiTimer > 0) continue;
      emp.aiTimer = diffConfig.interval * (0.75 + Math.random() * 0.5);

      const owned = [];
      for (let i = 0; i < systems.length; i++) {
        if (systems[i].owner === e) owned.push(systems[i]);
      }
      if (owned.length === 0) {
        emp.alive = false;
        continue;
      }

      // Build economy / military buildings
      if (Math.random() < diffConfig.buildChance) {
        if (emp.credits >= BUILDING_COSTS.tradepost && owned.filter((s) => s.buildings.tradepost).length < Math.max(2, Math.floor(owned.length / 4))) {
          const target = owned.find((s) => !s.buildings.tradepost && !s.isCapital) || owned[0];
          if (target && !target.buildings.tradepost) {
            emp.credits -= BUILDING_COSTS.tradepost;
            target.buildings.tradepost = true;
          }
        } else if (emp.credits >= BUILDING_COSTS.shipyard) {
          const target = owned.find((s) => !s.buildings.shipyard);
          if (target) {
            emp.credits -= BUILDING_COSTS.shipyard;
            target.buildings.shipyard = true;
          }
        } else if (emp.credits >= BUILDING_COSTS.artillery && owned.length > 5) {
          const frontier = owned.find((s) => !s.buildings.artillery && s.neighbors.some((n) => systems[n].owner !== e && systems[n].owner !== -1));
          if (frontier) {
            emp.credits -= BUILDING_COSTS.artillery;
            frontier.buildings.artillery = true;
          }
        } else if (emp.credits >= BUILDING_COSTS.warpgate && owned.length > 8) {
          const target = owned.find((s) => !s.buildings.warpgate);
          if (target) {
            emp.credits -= BUILDING_COSTS.warpgate;
            target.buildings.warpgate = true;
          }
        }
      }

      // Send fleets
      for (let k = 0; k < Math.min(owned.length, 4); k++) {
        const s = owned[Math.floor(Math.random() * owned.length)];
        if (s.ships < 18) continue;

        let bestTarget = -1;
        let bestPriority = -1;
        for (const nId of s.neighbors) {
          const n = systems[nId];
          if (n.owner === e) continue;
          const needed = n.ships * diffConfig.expandMult + 3;
          if (s.ships > needed) {
            const prio = (n.owner === -1 ? 40 : 60) + (n.isCapital ? 50 : 0) - n.ships;
            if (prio > bestPriority) {
              bestPriority = prio;
              bestTarget = nId;
            }
          }
        }

        if (bestTarget >= 0) {
          const send = Math.floor(s.ships * 0.65);
          launchFleet(s.id, bestTarget, send);
        } else if (s.ships > 65) {
          // Reinforce a neighbor closer to the front
          const frontN = s.neighbors.find((nId) =>
            systems[nId].owner === e &&
            systems[nId].neighbors.some((nn) => systems[nn].owner !== e)
          );
          if (frontN !== undefined) {
            launchFleet(s.id, frontN, Math.floor(s.ships * 0.5));
          }
        }
      }
    }
  }

  // --- Simulation Step ---
  function update(dt) {
    if (!gameRunning && !choosingSpawn) return;

    // Camera movement (WASD + R/F zoom)
    const panSpeed = 520 / cam.zoom;
    if (keys.has('w') || keys.has('arrowup')) cam.y -= panSpeed * dt;
    if (keys.has('s') || keys.has('arrowdown')) cam.y += panSpeed * dt;
    if (keys.has('a') || keys.has('arrowleft')) cam.x -= panSpeed * dt;
    if (keys.has('d') || keys.has('arrowright')) cam.x += panSpeed * dt;
    if (keys.has('r')) cam.zoom = Math.min(3.5, cam.zoom * (1 + 1.45 * dt));
    if (keys.has('f')) cam.zoom = Math.max(0.28, cam.zoom / (1 + 1.45 * dt));

    if (!gameRunning || gameOver || choosingSpawn) return;
    elapsed += dt;

    // Toast fade
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) toastEl.classList.add('hidden');
    }

    // Active research timers for empires (accelerated +18% per owned Research Center)
    for (let e = 0; e < empires.length; e++) {
      const emp = empires[e];
      if (!emp.alive || !emp.activeTech) continue;
      let rcCount = 0;
      for (let i = 0; i < systems.length; i++) {
        if (systems[i].owner === e && systems[i].buildings.research) rcCount++;
      }
      const speedMult = 1 + rcCount * 0.25;
      emp.activeTech.timer -= dt * speedMult;
      if (emp.activeTech.timer <= 0) {
        if (!emp.techs) emp.techs = {};
        emp.techs[emp.activeTech.id] = true;
        if (e === 0) showToast(`Research complete: ${emp.activeTech.name}!`);
        emp.activeTech = null;
        if (e === 0 && !techOverlay.classList.contains('hidden')) renderTechModal();
      }
    }

    // Track empire income & trade post counts for synergy multiplier
    const incomeAccum = new Float64Array(empires.length);
    const ownedCount = new Int32Array(empires.length);
    const tradePostCount = new Int32Array(empires.length);
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (s.owner >= 0 && s.buildings.tradepost) tradePostCount[s.owner]++;
    }

    // Ship production, supply lines, trade convoys, artillery
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (s.owner < 0) {
        // Severely nerfed tribe passive production with soft cap
        if (s.tribeId >= 0 && s.ships < TRIBE_SHIP_CAP) {
          s.ships = Math.min(TRIBE_SHIP_CAP, s.ships + TRIBE_PROD * dt);
        }
        continue;
      }
      const emp = empires[s.owner];
      ownedCount[s.owner]++;

      // Free ship production (modified by Empire Ethic & Tech)
      const empEthic = getEthic(s.owner);
      const syBonus = SHIPYARD_BONUS + getTechShipyardBonus(s.owner);
      const prodTech = hasTech(s.owner, 'mil5') ? 1.25 : 1.0;
      const prod = ((s.isCapital ? CAPITAL_PROD : NORMAL_PROD) + (s.buildings.shipyard ? syBonus : 0)) * empEthic.prodMult * prodTech;
      s.ships += prod * dt;

      // Warp Gate construction timer
      if (s.warpgateBuildTimer > 0) {
        s.warpgateBuildTimer -= dt;
        if (s.warpgateBuildTimer <= 0) {
          s.warpgateBuildTimer = 0;
          s.buildings.warpgate = true;
          if (s.owner === 0) {
            warpFlashes.push({ x: s.x, y: s.y, life: 0.6, maxLife: 0.6 });
            showToast(`Warp Gate online at ${s.name}!`);
          }
        }
      }

      // Base territory drip (small, OpenFront-style: larger empires have slightly easier floor)
      incomeAccum[s.owner] += (s.isCapital ? 4.5 : 0.55);

      // Building upkeep (modified by Empire Ethic & Tech)
      const upkMult = empEthic.upkeepMult * getTechUpkeepMult(s.owner);
      const warpUpkMult = hasTech(s.owner, 'log5') ? 0.5 : 1.0;
      if (s.buildings.shipyard) incomeAccum[s.owner] -= UPKEEP.shipyard * upkMult;
      if (s.buildings.artillery) incomeAccum[s.owner] -= UPKEEP.artillery * upkMult;
      if (s.buildings.warpgate) incomeAccum[s.owner] -= UPKEEP.warpgate * upkMult * warpUpkMult;
      if (s.buildings.research) incomeAccum[s.owner] -= UPKEEP.research * upkMult;

      // Trade Post income & convoys (max 2 + ethic/tech bonus active outbound per post, prefers farthest destination!)
      if (s.buildings.tradepost) {
        incomeAccum[s.owner] += TRADEPOST_BASE_INCOME;
        s.convoyTimer -= dt;
        if (s.convoyTimer <= 0) {
          s.convoyTimer = 10.5 + Math.random() * 4.5;
          const activeFromPost = convoys.reduce((acc, c) => acc + (c.fromId === s.id ? 1 : 0), 0);
          const extraCap = (empEthic.convoyCapBonus > 0 ? 1 : 0) + (hasTech(s.owner, 'log2') ? 1 : 0) + (hasTech(s.owner, 'log4') ? 1 : 0);
          if (activeFromPost < MAX_CONVOYS_PER_POST + extraCap) {
            // Find farthest owned Trade Post or Capital
            let bestTarget = null;
            let bestDist = -1;
            for (let j = 0; j < systems.length; j++) {
              if (j === i) continue;
              const t = systems[j];
              if (t.owner === s.owner && (t.buildings.tradepost || t.isCapital)) {
                const d = Math.hypot(t.x - s.x, t.y - s.y);
                if (d > bestDist) {
                  bestDist = d;
                  bestTarget = t;
                }
              }
            }
            if (bestTarget) {
              const synergy = 1 + 0.12 * Math.min(tradePostCount[s.owner], 8);
              const value = Math.round((55 + bestDist * 0.42) * synergy * empEthic.convoyMult);
              convoys.push({
                empireId: s.owner,
                fromId: i,
                toId: bestTarget.id,
                value,
                progress: 0,
                speed: CONVOY_SPEED,
                dist: Math.max(bestDist, 1),
              });
            }
          }
        }
      }

      // Autonomous Militrade patrol (2-jump radius, moves like trade ships, no controls needed)
      if (s.militradeDocked >= 1 && !fleets.some((f) => f.isMilitrade && f.empireId === s.owner && f.homeId === s.id)) {
        const twoJump = new Set([s.id]);
        const frontier = [s.id];
        for (let depth = 0; depth < 2; depth++) {
          const next = [];
          for (const u of frontier) {
            for (const v of systems[u].neighbors) {
              if (!twoJump.has(v)) {
                twoJump.add(v);
                next.push(v);
              }
            }
          }
          frontier.length = 0;
          frontier.push(...next);
        }
        const choices = [...twoJump].filter((id) => id !== s.id);
        if (choices.length > 0) {
          const targetId = choices[Math.floor(Math.random() * choices.length)];
          const patrolAmt = Math.floor(s.militradeDocked);
          const dist = Math.hypot(systems[targetId].x - s.x, systems[targetId].y - s.y);
          s.militradeDocked -= patrolAmt;
          fleets.push({
            id: nextFleetId++,
            empireId: s.owner,
            homeId: s.id,
            fromId: s.id,
            toId: targetId,
            path: [s.id, targetId, s.id],
            pathIdx: 1,
            ships: patrolAmt,
            progress: 0,
            speed: CONVOY_SPEED * 1.15,
            dist: Math.max(dist, 1),
            isWarp: false,
            isMilitrade: true,
          });
        }
      }

      // Supply line auto-send (supports multi-hop friendly paths & Warp Gate teleports!)
      if (s.supplyTo >= 0) {
        const path = findFriendlyPath(s.id, s.supplyTo, s.owner);
        if (!path) {
          s.supplyTo = -1;
        } else {
          s.supplyTimer -= dt;
          if (s.supplyTimer <= 0) {
            s.supplyTimer = SUPPLY_INTERVAL;
            if (s.ships >= 6) {
              launchFleet(s.id, s.supplyTo, Math.floor(s.ships * 0.5), path);
            }
          }
        }
      }

      // Artillery Station
      if (s.buildings.artillery) {
        s.artilleryCooldown -= dt;
        if (s.artilleryCooldown <= 0) {
          let hit = false;
          for (const f of fleets) {
            if (f.empireId === s.owner || f.ships <= 0) continue;
            const fx = systems[f.fromId].x + (systems[f.toId].x - systems[f.fromId].x) * f.progress;
            const fy = systems[f.fromId].y + (systems[f.toId].y - systems[f.fromId].y) * f.progress;
            if (dist2(s.x, s.y, fx, fy) <= ARTILLERY_RANGE * ARTILLERY_RANGE) {
              f.ships -= ARTILLERY_DPS * 0.25;
              beams.push({ x1: s.x, y1: s.y, x2: fx, y2: fy, color: emp.color, life: 0.18 });
              hit = true;
              break;
            }
          }
          if (hit) s.artilleryCooldown = 0.25;
        }
      }
    }

    // Apply income + capped treasury interest
    for (let e = 0; e < empires.length; e++) {
      const emp = empires[e];
      if (!emp.alive) continue;
      if (ownedCount[e] === 0) {
        emp.alive = false;
        continue;
      }
      const interest = Math.min(INTEREST_CAP, emp.credits * INTEREST_RATE);
      const totalInc = incomeAccum[e] + interest;
      emp.credits += totalInc * dt;
      emp.lastIncome = totalInc;
    }

    // Move fleets & mid-lane 1:1 attrition
    for (let i = 0; i < fleets.length; i++) {
      const f = fleets[i];
      if (f.ships <= 0) continue;
      f.progress += (f.speed * dt) / f.dist;
    }

    // Check head-on collisions on same lane
    for (let i = 0; i < fleets.length; i++) {
      const a = fleets[i];
      if (a.ships <= 0) continue;
      for (let j = i + 1; j < fleets.length; j++) {
        const b = fleets[j];
        if (b.ships <= 0 || a.empireId === b.empireId) continue;
        if (a.fromId === b.toId && a.toId === b.fromId) {
          if (a.progress + b.progress >= 1.0) {
            const clash = Math.min(a.ships, b.ships);
            a.ships -= clash;
            b.ships -= clash;
          }
        }
      }
    }

    // Resolve arrivals
    for (let i = fleets.length - 1; i >= 0; i--) {
      const f = fleets[i];
      if (f.ships <= 0) {
        fleets.splice(i, 1);
        continue;
      }
      if (f.progress >= 1.0) {
        const target = systems[f.toId];
        if (target.owner === f.empireId) {
          // Multi-hop: continue along friendly path if there are more hops
          if (f.path && f.pathIdx + 1 < f.path.length) {
            const nextId = f.path[f.pathIdx + 1];
            const nextSys = systems[nextId];
            const isWarp = target.buildings.warpgate && nextSys.owner === f.empireId && nextSys.buildings.warpgate;
            if (target.neighbors.includes(nextId) || isWarp) {
              const dist = Math.hypot(nextSys.x - target.x, nextSys.y - target.y);
              if (isWarp) {
                warpFlashes.push({ x: target.x, y: target.y, life: 0.45, maxLife: 0.45 });
                warpFlashes.push({ x: nextSys.x, y: nextSys.y, life: 0.45, maxLife: 0.45 });
              }
              f.fromId = target.id;
              f.toId = nextId;
              f.pathIdx++;
              f.progress = isWarp ? 1.0 : 0;
              f.dist = Math.max(dist, 1);
              f.isWarp = isWarp;
              f.speed = SHIP_SPEED * (f.isMilitrade ? 1.35 : 1.0);
              continue;
            }
          }
          if (f.isMilitrade) target.militradeDocked += f.ships;
          else target.ships += f.ships;
        } else {
          // 1:1 ship attrition combat
          const attacker = empires[f.empireId];
          const prevOwner = target.owner;
          const remaining = f.ships - target.ships;
          if (remaining > 0) {
            const prevTribe = target.tribeId;
            target.owner = f.empireId;
            target.tribeId = -1;
            target.ships = remaining;
            target.supplyTo = -1;
            // Capture bounty / tribe absorption / capital raid
            if (attacker && attacker.alive) {
              let bounty = target.isCapital ? 450 : (prevOwner >= 0 ? 65 : (prevTribe >= 0 ? 110 : 25));
              // Check if a tribe was fully absorbed
              if (prevTribe >= 0 && !systems.some((sys) => sys.tribeId === prevTribe)) {
                tribes[prevTribe].alive = false;
                bounty += 180;
                if (f.empireId === 0) {
                  showToast(`Absorbed tribe! +${bounty} Cr`);
                }
              }
              attacker.credits += bounty;
              if (f.empireId === 0 && target.isCapital) {
                showToast(`Captured capital ${target.name}! +${bounty} Cr`);
              } else if (f.empireId === 0 && prevOwner >= 0 && !systems.some((sys) => sys.owner === prevOwner)) {
                empires[prevOwner].alive = false;
                attacker.credits += 300;
                showToast(`${empires[prevOwner].name} conquered! +300 Cr`);
              }
            }
            if (prevOwner >= 0 && target.isCapital) {
              target.isCapital = false;
            }
          } else {
            target.ships = Math.max(0, -remaining);
          }
        }
        fleets.splice(i, 1);
      }
    }

    // Update trade convoys (+ Militrade raid/intercept with 2x defense bonus)
    for (let i = convoys.length - 1; i >= 0; i--) {
      const c = convoys[i];
      c.progress += (c.speed * dt) / c.dist;
      const cx = systems[c.fromId].x + (systems[c.toId].x - systems[c.fromId].x) * c.progress;
      const cy = systems[c.fromId].y + (systems[c.toId].y - systems[c.fromId].y) * c.progress;

      let raided = false;
      for (const f of fleets) {
        if (!f.isMilitrade || f.empireId === c.empireId || f.ships <= 0) continue;
        const fx = systems[f.fromId].x + (systems[f.toId].x - systems[f.fromId].x) * f.progress;
        const fy = systems[f.fromId].y + (systems[f.toId].y - systems[f.fromId].y) * f.progress;
        if (dist2(cx, cy, fx, fy) < 28 * 28) {
          // Check nearby friendly Militrade defenders (2x defense bonus!)
          let defPower = 0;
          for (const d of fleets) {
            if (!d.isMilitrade || d.empireId !== c.empireId || d.ships <= 0) continue;
            const dx = systems[d.fromId].x + (systems[d.toId].x - systems[d.fromId].x) * d.progress;
            const dy = systems[d.fromId].y + (systems[d.toId].y - systems[d.fromId].y) * d.progress;
            if (dist2(cx, cy, dx, dy) < 60 * 60) defPower += d.ships * MILITRADE_DEFENSE_MULT;
          }
          if (defPower > f.ships) {
            f.ships = 0;
          } else {
            f.ships -= defPower / MILITRADE_DEFENSE_MULT;
            const raider = empires[f.empireId];
            if (raider && raider.alive) {
              raider.credits += c.value;
              if (f.empireId === 0) {
                popups.push({ x: cx, y: cy - 10, text: `RAID +${c.value} Cr`, life: 1.6, maxLife: 1.6 });
              }
            }
            raided = true;
          }
          break;
        }
      }
      if (raided) {
        convoys.splice(i, 1);
        continue;
      }

      if (c.progress >= 1.0) {
        const emp = empires[c.empireId];
        const target = systems[c.toId];
        if (emp && emp.alive && target && target.owner === c.empireId) {
          emp.credits += c.value;
          if (c.empireId === 0) {
            popups.push({ x: target.x, y: target.y - 14, text: `+${c.value} Cr`, life: 1.6, maxLife: 1.6 });
          }
        }
        convoys.splice(i, 1);
      }
    }

    // Fade artillery beams & credit popups
    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].life -= dt;
      if (beams[i].life <= 0) beams.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].life -= dt;
      popups[i].y -= 16 * dt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }
    for (let i = warpFlashes.length - 1; i >= 0; i--) {
      warpFlashes[i].life -= dt;
      if (warpFlashes[i].life <= 0) warpFlashes.splice(i, 1);
    }

    // AI
    updateAI(dt);

    // Check victory / defeat
    const aliveEmpires = empires.filter((e) => e.alive);
    if (!empires[0].alive) {
      endGame(false, 'Your empire has fallen.');
    } else if (aliveEmpires.length === 1 && aliveEmpires[0].id === 0) {
      endGame(true, `You conquered the galaxy in ${Math.floor(elapsed)}s!`);
    }

    // Throttled UI update
    uiAccum += dt;
    if (uiAccum >= 0.25) {
      uiAccum = 0;
      updateHUD();
    }

    // Periodic auto-save to host (/api/save) + browser localStorage
    saveAccum += dt;
    if (saveAccum >= 10) {
      saveAccum = 0;
      saveGame();
    }
  }

  function updateHUD() {
    timerText.textContent = choosingSpawn ? 'SPAWN' : `${Math.floor(elapsed)}s`;
    statusText.textContent = choosingSpawn
      ? 'Click any star system to choose your capital'
      : gameOver
      ? 'Game over'
      : 'Game in progress';

    sendAmountBox.classList.remove('hidden');
    sendAmountValue.textContent = typedSendDigits.length > 0 ? typedSendDigits : `${sendPercent}%`;

    // Compute counts
    const sysCounts = new Int32Array(empires.length);
    let playerShips = 0;
    let playerProd = 0;
    let playerUpkeep = 0;
    const pUpkeepMult = getEthic(0).upkeepMult;
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (s.owner >= 0) {
        sysCounts[s.owner]++;
        if (s.owner === 0) {
          playerShips += s.ships;
          playerProd += (s.isCapital ? CAPITAL_PROD : NORMAL_PROD) + (s.buildings.shipyard ? SHIPYARD_BONUS : 0);
          if (s.buildings.shipyard) playerUpkeep += UPKEEP.shipyard * pUpkeepMult;
          if (s.buildings.artillery) playerUpkeep += UPKEEP.artillery * pUpkeepMult;
          if (s.buildings.warpgate) playerUpkeep += UPKEEP.warpgate * pUpkeepMult;
          if (s.buildings.research) playerUpkeep += UPKEEP.research * pUpkeepMult;
        }
      }
    }

    const pEmp = empires[0];
    statSystems.textContent = String(sysCounts[0]);
    if (statEthic) statEthic.textContent = getEthic(0).label;
    statShips.textContent = String(Math.floor(playerShips));
    statProd.textContent = `${playerProd.toFixed(2)} /sec`;
    statCredits.textContent = String(Math.floor(pEmp.credits));
    statIncome.textContent = `${pEmp.lastIncome.toFixed(1)} /sec`;
    if (statUpkeep) statUpkeep.textContent = playerUpkeep > 0 ? `-${playerUpkeep.toFixed(1)} /sec` : '0 /sec';

    // Building button states (dynamic price + upkeep + show unlocked Innovation buildings!)
    for (const btn of buildButtons) {
      const b = btn.dataset.building;
      const reqTech = btn.dataset.reqTech;
      if (reqTech) {
        if (hasTech(0, reqTech)) btn.classList.remove('hidden');
        else btn.classList.add('hidden');
      }
      const cost = getBuildingCost(b, 0);
      const upk = UPKEEP[b] ? (UPKEEP[b] * pUpkeepMult) : 0;
      btn.disabled = pEmp.credits < cost;
      const priceEl = btn.querySelector('.price');
      if (priceEl) {
        priceEl.textContent = upk > 0 ? `${cost} (-${upk.toFixed(1)}/s)` : `Price: ${cost}`;
      }
    }

    // Leaderboard sorted by % of galaxy
    const rows = empires.map((e) => ({
      name: e.name,
      tag: ETHICS[e.ethic]?.tag || '',
      pct: systems.length ? (sysCounts[e.id] / systems.length) * 100 : 0,
      alive: e.alive,
      isPlayer: e.isPlayer,
      color: e.color,
    }));
    rows.sort((a, b) => b.pct - a.pct);

    leaderboardEl.innerHTML = rows
      .map(
        (r) =>
          `<div class="lb-row${r.alive ? '' : ' dead'}" style="color:${r.isPlayer ? r.color : '#e2e2e2'}"><span>${r.name}${r.tag ? ' [' + r.tag + ']' : ''}:</span><span>${r.pct.toFixed(2)}%</span></div>`
      )
      .join('');
  }

  function endGame(victory, subtitle) {
    gameOver = true;
    gameRunning = false;
    endTitle.textContent = victory ? 'VICTORY' : 'DEFEAT';
    endTitle.style.color = victory ? '#7ee787' : '#ff4a4a';
    endSubtitle.textContent = subtitle;
    endOverlay.classList.remove('hidden');
  }

  // Pre-rendered soft radial nebula puff (eliminates hard circle edges & runs super fast)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 256;
  glowCanvas.height = 256;
  const gCtx = glowCanvas.getContext('2d');
  const gGrad = gCtx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gGrad.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
  gGrad.addColorStop(0.35, 'rgba(235, 235, 245, 0.04)');
  gGrad.addColorStop(0.7, 'rgba(200, 200, 220, 0.012)');
  gGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 256, 256);

  // --- Rendering ---
  function render() {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // 1a. Mottled nebula cloud banks (drawn under the web so voids read as true darkness)
    for (let i = 0; i < bokeh.length; i++) {
      const p = bokeh[i];
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(glowCanvas, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }
    ctx.globalAlpha = 1;

    // 1. Star-attached soft nebula glow (broader clouds bridging the mid-ring smoothly)
    ctx.save();
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      ctx.drawImage(glowCanvas, s.x - 180, s.y - 180, 360, 360);
    }
    ctx.restore();

    // Asymmetric off-center nebula lobes (upper-left & mid-left mass matching reference)
    const lobe1 = ctx.createRadialGradient(-260, -140, 20, -260, -140, 560);
    lobe1.addColorStop(0, 'rgba(235, 235, 245, 0.14)');
    lobe1.addColorStop(0.5, 'rgba(200, 200, 215, 0.05)');
    lobe1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = lobe1;
    ctx.beginPath();
    ctx.arc(-260, -140, 560, 0, Math.PI * 2);
    ctx.fill();

    const lobe2 = ctx.createRadialGradient(-120, 110, 10, -120, 110, 440);
    lobe2.addColorStop(0, 'rgba(220, 220, 235, 0.09)');
    lobe2.addColorStop(0.55, 'rgba(190, 190, 210, 0.03)');
    lobe2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = lobe2;
    ctx.beginPath();
    ctx.arc(-120, 110, 440, 0, Math.PI * 2);
    ctx.fill();

    // Single unified bright white-hot core orb anchored at GALAXY_CONFIG.coreOffset
    const cx = GALAXY_CONFIG.coreOffset.x;
    const cy = GALAXY_CONFIG.coreOffset.y;
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 360);
    coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
    coreGrad.addColorStop(0.08, 'rgba(245, 245, 255, 0.52)');
    coreGrad.addColorStop(0.22, 'rgba(220, 220, 238, 0.22)');
    coreGrad.addColorStop(0.55, 'rgba(180, 180, 200, 0.06)');
    coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 360, 0, Math.PI * 2);
    ctx.fill();

    // 1b. Stellaris-style Voronoi territory borders (flat uniform fill + crisp outer contour)
    ctx.save();
    for (let e = 0; e < empires.length; e++) {
      const emp = empires[e];
      if (!emp.alive) continue;
      let hasAny = false;
      ctx.beginPath();
      for (let i = 0; i < systems.length; i++) {
        const s = systems[i];
        if (s.owner !== e || !s.cell || s.cell.length < 3 || !isSystemVisibleToPlayer(s)) continue;
        hasAny = true;
        ctx.moveTo(s.cell[0].x, s.cell[0].y);
        for (let k = 1; k < s.cell.length; k++) {
          ctx.lineTo(s.cell[k].x, s.cell[k].y);
        }
        ctx.closePath();
      }
      if (!hasAny) continue;
      ctx.fillStyle = emp.color;
      ctx.globalAlpha = 0.2;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Crisp outer border contour lines (internal edges between same-owner systems are omitted)
    ctx.lineWidth = Math.max(1.2, 2.2 / Math.max(cam.zoom, 0.5));
    ctx.lineCap = 'round';
    for (let e = 0; e < empires.length; e++) {
      const emp = empires[e];
      if (!emp.alive) continue;
      ctx.strokeStyle = emp.color;
      ctx.beginPath();
      let hasEdge = false;
      for (let i = 0; i < systems.length; i++) {
        const s = systems[i];
        if (s.owner !== e || !s.cell || s.cell.length < 3 || !isSystemVisibleToPlayer(s)) continue;
        const n = s.cell.length;
        for (let k = 0; k < n; k++) {
          const a = s.cell[k];
          const b = s.cell[(k + 1) % n];
          const nId = a.edgeN;
          if (nId >= 0 && systems[nId].owner === e) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          hasEdge = true;
        }
      }
      if (hasEdge) ctx.stroke();
    }
    ctx.restore();

    // 2. Hyperlanes (variable brightness by depth/length so outer edges taper softly into tendrils)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = Math.max(0.55, 0.85 / Math.max(cam.zoom, 0.35));
    for (let i = 0; i < lanes.length; i++) {
      const l = lanes[i];
      const a = systems[l.a];
      const b = systems[l.b];
      const aVis = isSystemVisibleToPlayer(a);
      const bVis = isSystemVisibleToPlayer(b);

      if (a.owner === 0 || b.owner === 0) {
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, a.owner === 0 ? '#ff2a2a' : 'rgba(180,180,185,0.38)');
        grad.addColorStop(1, b.owner === 0 ? '#ff2a2a' : 'rgba(180,180,185,0.38)');
        ctx.strokeStyle = grad;
      } else if (aVis && bVis && a.owner >= 0 && a.owner === b.owner) {
        ctx.strokeStyle = empires[a.owner].color + '88';
      } else {
        const midR = Math.hypot((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
        const depthFade = Math.max(0.11, 0.34 - (midR / 1350) * 0.22);
        const lenFade = Math.max(0.65, 1.0 - (l.dist / 420) * 0.35);
        ctx.strokeStyle = `rgba(225, 225, 232, ${(depthFade * lenFade).toFixed(3)})`;
      }

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Supply lines for player
    ctx.save();
    ctx.setLineDash([7 / cam.zoom, 6 / cam.zoom]);
    ctx.lineWidth = 2.0 / Math.max(cam.zoom, 0.5);
    ctx.strokeStyle = 'rgba(255, 220, 120, 0.75)';
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (s.owner === 0 && s.supplyTo >= 0) {
        const t = systems[s.supplyTo];
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3b. Multi-hop rally preview when hovering a target with selected systems
    if (hoveredId >= 0 && selectedIds.size > 0) {
      ctx.save();
      ctx.lineWidth = 1.8 / Math.max(cam.zoom, 0.5);
      for (const sId of selectedIds) {
        if (sId === hoveredId) continue;
        const s = systems[sId];
        if (!s || s.owner !== 0) continue;
        const path = findFriendlyPath(sId, hoveredId, 0);
        if (!path || path.length < 2) continue;
        for (let p = 0; p + 1 < path.length; p++) {
          const a = systems[path[p]];
          const b = systems[path[p + 1]];
          const isWarpHop = a.buildings.warpgate && b.owner === 0 && b.buildings.warpgate;
          ctx.setLineDash(isWarpHop ? [4 / cam.zoom, 4 / cam.zoom] : [8 / cam.zoom, 6 / cam.zoom]);
          ctx.strokeStyle = isWarpHop ? 'rgba(56, 189, 248, 0.85)' : 'rgba(255, 255, 255, 0.45)';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 4. Artillery ranges for selected systems
    for (const sId of selectedIds) {
      const s = systems[sId];
      if (s && s.owner === 0 && s.buildings.artillery) {
        ctx.strokeStyle = 'rgba(255, 70, 70, 0.35)';
        ctx.lineWidth = 1.5 / Math.max(cam.zoom, 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, ARTILLERY_RANGE, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5. Trade convoys
    for (const c of convoys) {
      if (c.empireId !== 0) continue;
      const from = systems[c.fromId];
      const to = systems[c.toId];
      const x = from.x + (to.x - from.x) * c.progress;
      const y = from.y + (to.y - from.y) * c.progress;
      ctx.save();
      ctx.shadowColor = '#f4c44e';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#f4c44e';
      ctx.beginPath();
      ctx.arc(x, y, 4.2 / Math.max(cam.zoom, 0.55), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Fleets in transit
    for (const f of fleets) {
      const from = systems[f.fromId];
      const to = systems[f.toId];
      if (!isSystemVisibleToPlayer(from) && !isSystemVisibleToPlayer(to) && f.empireId !== 0) continue;
      const x = from.x + (to.x - from.x) * f.progress;
      const y = from.y + (to.y - from.y) * f.progress;
      const col = empires[f.empireId].color;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, (f.isWarp ? 5.2 : 4.0) / Math.max(cam.zoom, 0.55), 0, Math.PI * 2);
      ctx.fill();

      if (cam.zoom > 0.55) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `${Math.round(10 / Math.max(cam.zoom, 0.65))}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(Math.ceil(f.ships), x, y - 6 / cam.zoom);
      }
    }

    // 7. Artillery beams
    for (const b of beams) {
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = Math.max(0, b.life / 0.18);
      ctx.lineWidth = 2.2 / Math.max(cam.zoom, 0.5);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 7b. Floating trade payout popups
    for (const p of popups) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = '#f4c44e';
      ctx.font = `bold ${Math.round(12 / Math.max(cam.zoom, 0.65))}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(p.text, p.x, p.y);
      ctx.globalAlpha = 1;
    }

    // 7c. Warp Gate teleport flash rings
    for (const wf of warpFlashes) {
      const t = 1 - wf.life / wf.maxLife;
      ctx.globalAlpha = Math.max(0, wf.life / wf.maxLife);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.0 / Math.max(cam.zoom, 0.5);
      ctx.beginPath();
      ctx.arc(wf.x, wf.y, 10 + t * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 8. Star Systems (hide unowned dots when zoomed out so only the crystalline web pops!)
    const showLabels = cam.zoom >= 0.52;
    const hideNeutralDots = cam.zoom < 0.55;
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      const vis = isSystemVisibleToPlayer(s);
      const isSelected = selectedIds.has(i);
      const isHovered = hoveredId === i;

      if (hideNeutralDots && !choosingSpawn && !vis && !isSelected && !isHovered) continue;

      let nodeColor = '#e6e6e6';
      if (s.owner >= 0 && vis) {
        nodeColor = empires[s.owner].color;
      } else if (s.tribeId >= 0 && vis) {
        nodeColor = '#52525b'; // dark non-player tribe color
      }

      const r = (s.isCapital ? (hideNeutralDots ? 5.8 : 9.0) : 6.0) / Math.max(Math.min(cam.zoom, 1.3), 0.72);

      // Outer glow for owned / capital / selected (softened so they don't look like neon thumbtacks)
      if ((s.owner >= 0 && vis) || isSelected || isHovered) {
        ctx.save();
        ctx.shadowColor = isSelected ? 'rgba(255,255,255,0.45)' : nodeColor;
        ctx.shadowBlur = hideNeutralDots ? 6 : (s.isCapital ? 14 : 9);
        ctx.globalAlpha = hideNeutralDots && s.owner !== 0 ? 0.58 : 1;
        ctx.fillStyle = nodeColor;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (s.tribeId >= 0 && vis) {
        ctx.fillStyle = '#3f3f46';
        ctx.strokeStyle = '#71717a';
        ctx.lineWidth = 1.2 / Math.max(cam.zoom, 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = vis ? '#e8e8e8' : 'rgba(200, 200, 205, 0.55)';
        ctx.beginPath();
        ctx.arc(s.x, s.y, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warp Gate construction progress arc
      if (s.owner === 0 && s.warpgateBuildTimer > 0) {
        const frac = 1 - s.warpgateBuildTimer / WARP_BUILD_TIME;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2 / Math.max(cam.zoom, 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 9 / cam.zoom, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
      }

      // Selection ring (softer alpha)
      if (isSelected) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1.0 / Math.max(cam.zoom, 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4.5 / cam.zoom, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isHovered) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.2 / Math.max(cam.zoom, 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4 / cam.zoom, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Tiny building & docked militrade markers for owned systems
      if (s.owner === 0 && cam.zoom >= 0.55) {
        const marks = [];
        if (s.buildings.artillery) marks.push('A');
        if (s.buildings.shipyard) marks.push('S');
        if (s.buildings.tradepost) marks.push('T');
        if (s.buildings.warpgate) marks.push('W');
        if (s.buildings.research) marks.push('R');
        if (marks.length) {
          ctx.fillStyle = '#f4c44e';
          ctx.font = `bold 9px "Courier New", monospace`;
          ctx.textAlign = 'left';
          ctx.fillText(marks.join(''), s.x + r + 4, s.y + 3);
        }
        const innMarks = [];
        if (s.buildings.beacon) innMarks.push('R');
        if (s.buildings.shield) innMarks.push('S');
        if (s.buildings.exchange) innMarks.push('B');
        if (s.buildings.foundry) innMarks.push('F');
        if (s.buildings.citadel) innMarks.push('C');
        if (innMarks.length) {
          ctx.fillStyle = '#c084fc';
          ctx.font = `bold 9px "Courier New", monospace`;
          ctx.textAlign = 'left';
          ctx.fillText(innMarks.join(''), s.x + r + 4, s.y + (marks.length ? 12 : 3));
        }
        if (s.militradeDocked > 0) {
          ctx.fillStyle = '#38bdf8';
          ctx.font = `bold 9px "Courier New", monospace`;
          ctx.textAlign = 'right';
          ctx.fillText(`M${s.militradeDocked}`, s.x - r - 4, s.y + 3);
        }
      }

      // Labels (ship count above, name below)
      if (showLabels && vis) {
        ctx.textAlign = 'center';
        ctx.font = '12px "Courier New", monospace';
        ctx.fillStyle = s.owner >= 0 ? empires[s.owner].color : '#c8c8c8';
        ctx.fillText(String(Math.floor(s.ships)), s.x, s.y - r - 8);
        ctx.fillText(s.name, s.x, s.y + r + 14);
        if (s.isCapital && s.owner >= 0) {
          ctx.font = '10px "Courier New", monospace';
          ctx.fillText(`${empires[s.owner].name}'s Capital`, s.x, s.y + r + 26);
        }
      } else if (!showLabels && s.isCapital && s.owner >= 0) {
        ctx.textAlign = 'center';
        ctx.font = '11px "Courier New", monospace';
        ctx.fillStyle = empires[s.owner].color;
        ctx.fillText(empires[s.owner].name, s.x, s.y - r - 8);
      }
    }

    ctx.restore();

    // Box selection overlay (top->bottom = normal square, bottom->top = dashed cyan "snip" mode)
    if (isBoxSelecting) {
      const x = Math.min(boxStartX, boxEndX);
      const y = Math.min(boxStartY, boxEndY);
      const w = Math.abs(boxEndX - boxStartX);
      const h = Math.abs(boxEndY - boxStartY);
      const isSnip = boxEndY < boxStartY;
      ctx.save();
      ctx.fillStyle = isSnip ? 'rgba(56, 189, 248, 0.09)' : 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = isSnip ? 'rgba(56, 189, 248, 0.75)' : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      if (isSnip) ctx.setLineDash([5, 4]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }

    // Minimap (top-left monochrome corner map)
    if (gameRunning && systems.length > 0) {
      const mmW = 148;
      const mmH = 148;
      const mmX = 12;
      const mmY = 12;
      const span = 1280;
      ctx.fillStyle = 'rgba(10, 10, 12, 0.82)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1;
      ctx.fillRect(mmX, mmY, mmW, mmH);
      ctx.strokeRect(mmX, mmY, mmW, mmH);

      for (let i = 0; i < systems.length; i++) {
        const s = systems[i];
        const px = mmX + mmW / 2 + (s.x / span) * (mmW * 0.46);
        const py = mmY + mmH / 2 + (s.y / span) * (mmH * 0.46);
        if (s.owner === 0) {
          ctx.fillStyle = '#ff2a2a';
          ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        } else if (s.isCapital && s.owner >= 0) {
          ctx.fillStyle = empires[s.owner].color;
          ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        } else {
          ctx.fillStyle = 'rgba(200, 200, 210, 0.35)';
          ctx.fillRect(px - 0.5, py - 0.5, 1, 1);
        }
      }
      // Viewport box
      const vx = mmX + mmW / 2 + ((cam.x - width / (2 * cam.zoom)) / span) * (mmW * 0.46);
      const vy = mmY + mmH / 2 + ((cam.y - height / (2 * cam.zoom)) / span) * (mmH * 0.46);
      const vw = (width / cam.zoom / span) * (mmW * 0.46);
      const vh = (height / cam.zoom / span) * (mmH * 0.46);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.strokeRect(vx, vy, vw, vh);
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // --- Input Events ---
  function findSystemAtScreen(sx, sy) {
    const w = screenToWorld(sx, sy);
    const hitR = 18 / Math.max(Math.min(cam.zoom, 1.3), 0.55);
    let best = -1;
    let bestD2 = hitR * hitR;
    for (let i = 0; i < systems.length; i++) {
      const d2 = dist2(w.x, w.y, systems[i].x, systems[i].y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    if (!gameRunning && !choosingSpawn) return;
    if (e.button === 2) {
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      camStartX = cam.x;
      camStartY = cam.y;
    } else if (e.button === 0) {
      if (choosingSpawn) {
        const hit = findSystemAtScreen(e.clientX, e.clientY);
        if (hit >= 0) {
          finalizeSpawns(hit);
          choosingSpawn = false;
          gameRunning = true;
          topHud.classList.remove('hidden');
          buildingsPanel.classList.remove('hidden');
          bottomBar.classList.remove('hidden');
          rightHud.classList.remove('hidden');
          showToast(`Capital founded at ${systems[hit].name}!`);
          updateHUD();
        }
        return;
      }
      // Click on top-left minimap jumps camera
      if (e.clientX >= 12 && e.clientX <= 160 && e.clientY >= 12 && e.clientY <= 160) {
        const span = 1280;
        cam.x = ((e.clientX - 12 - 74) / (148 * 0.46)) * span;
        cam.y = ((e.clientY - 12 - 74) / (148 * 0.46)) * span;
        return;
      }
      isBoxSelecting = true;
      boxStartX = e.clientX;
      boxStartY = e.clientY;
      boxEndX = e.clientX;
      boxEndY = e.clientY;
    }
  });

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (isPanning) {
      cam.x = camStartX - (e.clientX - panStartX) / cam.zoom;
      cam.y = camStartY - (e.clientY - panStartY) / cam.zoom;
    }
    if (isBoxSelecting) {
      boxEndX = e.clientX;
      boxEndY = e.clientY;
    }
    hoveredId = findSystemAtScreen(mouseX, mouseY);
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) {
      isPanning = false;
    } else if (e.button === 0 && isBoxSelecting) {
      isBoxSelecting = false;
      const dist = Math.hypot(boxEndX - boxStartX, boxEndY - boxStartY);
      if (dist < 6) {
        const hit = findSystemAtScreen(e.clientX, e.clientY);
        if (!e.shiftKey) selectedIds.clear();
        if (hit >= 0 && systems[hit].owner === 0) {
          if (e.shiftKey && selectedIds.has(hit)) selectedIds.delete(hit);
          else selectedIds.add(hit);
        }
      } else {
        if (!e.shiftKey) selectedIds.clear();
        const minX = Math.min(boxStartX, boxEndX);
        const maxX = Math.max(boxStartX, boxEndX);
        const minY = Math.min(boxStartY, boxEndY);
        const maxY = Math.max(boxStartY, boxEndY);
        const isSnip = boxEndY < boxStartY;
        for (let i = 0; i < systems.length; i++) {
          const s = systems[i];
          if (s.owner !== 0) continue;
          if (isSnip && s.ships < 20 && s.supplyTo < 0) continue;
          const sp = worldToScreen(s.x, s.y);
          if (sp.x >= minX && sp.x <= maxX && sp.y >= minY && sp.y <= maxY) {
            selectedIds.add(i);
          }
        }
      }
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!gameRunning && !choosingSpawn) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      cam.zoom = Math.max(0.28, Math.min(3.5, cam.zoom * factor));
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);

    if (k === 'escape') {
      helpOverlay.classList.add('hidden');
      techOverlay.classList.add('hidden');
      return;
    }

    if (!gameRunning || gameOver) return;

    if (k === 'z') {
      selectedIds.clear();
    } else if (k === 'q' || k === 'e') {
      handleSendToHovered();
    } else if (k === 'c') {
      handleSupplyLine();
    } else if (k === 't') {
      typedSendDigits = '';
      sendPercent = Math.min(100, sendPercent + 10);
      updateHUD();
    } else if (k === 'g') {
      typedSendDigits = '';
      sendPercent = Math.max(10, sendPercent - 10);
      updateHUD();
    } else if (k === '1') {
      buildOnSelected('artillery');
    } else if (k === '2') {
      buildOnSelected('shipyard');
    } else if (k === '3') {
      buildOnSelected('tradepost');
    } else if (k === '4') {
      buildOnSelected('warpgate');
    } else if (k === '5') {
      buildOnSelected('research');
    } else if (k === 'm') {
      convertToMilitrade();
    } else if (k === 'v') {
      dispatchMilitradeToHovered();
    } else if (k >= '0' && k <= '9') {
      if (typedSendDigits.length < 5) typedSendDigits += k;
      updateHUD();
    } else if (k === 'backspace') {
      typedSendDigits = typedSendDigits.slice(0, -1);
      updateHUD();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });

  // --- UI Buttons ---
  systemCountSlider.addEventListener('input', () => {
    systemCountLabel.textContent = systemCountSlider.value;
  });

  function startNewGame() {
    difficulty = difficultySelect.value;
    const count = parseInt(systemCountSlider.value, 10) || 570;
    choosingSpawn = true;
    gameRunning = false;
    gameOver = false;
    elapsed = 0;
    generateGalaxy(count);
    cam.x = 0;
    cam.y = 0;
    cam.zoom = 0.36;

    startOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    helpOverlay.classList.add('hidden');
    topHud.classList.remove('hidden');
    buildingsPanel.classList.add('hidden');
    bottomBar.classList.add('hidden');
    rightHud.classList.add('hidden');
    updateHUD();
  }

  // --- Auto-Save / Cross-Browser Resume (Host /api/save + localStorage) ---
  function serializeGame() {
    return JSON.stringify({
      version: 1,
      elapsed,
      difficulty,
      cam: { x: cam.x, y: cam.y, zoom: cam.zoom },
      systems,
      lanes,
      empires,
      tribes,
      fleets,
      convoys,
    });
  }

  function saveGame() {
    if (!gameRunning || gameOver || choosingSpawn) return;
    try {
      const data = serializeGame();
      localStorage.setItem('starweb_save', data);
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: data,
      }).catch(() => {});
    } catch (_) {}
  }

  function applySaveData(data) {
    if (!data || !Array.isArray(data.systems) || !Array.isArray(data.empires)) return false;
    systems = data.systems;
    lanes = data.lanes || [];
    empires = data.empires;
    tribes = data.tribes || [];
    fleets = data.fleets || [];
    convoys = data.convoys || [];
    elapsed = data.elapsed || 0;
    difficulty = data.difficulty || 'normal';
    if (data.cam) {
      cam.x = data.cam.x || 0;
      cam.y = data.cam.y || 0;
      cam.zoom = data.cam.zoom || 1;
    }
    selectedIds.clear();
    beams = [];
    popups = [];
    warpFlashes = [];
    choosingSpawn = false;
    gameOver = false;
    gameRunning = true;

    startOverlay.classList.add('hidden');
    endOverlay.classList.add('hidden');
    helpOverlay.classList.add('hidden');
    topHud.classList.remove('hidden');
    buildingsPanel.classList.remove('hidden');
    bottomBar.classList.remove('hidden');
    rightHud.classList.remove('hidden');
    updateHUD();
    showToast(`Resumed save (${Math.floor(elapsed)}s)`);
    return true;
  }

  let pendingSave = null;
  async function checkExistingSave() {
    try {
      const res = await fetch('/api/save');
      if (res.ok) {
        pendingSave = await res.json();
        continueBtn.classList.remove('hidden');
        return;
      }
    } catch (_) {}
    try {
      const local = localStorage.getItem('starweb_save');
      if (local) {
        pendingSave = JSON.parse(local);
        continueBtn.classList.remove('hidden');
      }
    } catch (_) {}
  }

  startBtn.addEventListener('click', startNewGame);
  continueBtn.addEventListener('click', () => {
    if (pendingSave) applySaveData(pendingSave);
  });
  window.addEventListener('beforeunload', saveGame);
  checkExistingSave();
  restartBtn.addEventListener('click', () => {
    endOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
  });

  buildButtons.forEach((btn) => {
    btn.addEventListener('click', () => buildOnSelected(btn.dataset.building));
  });
  militradeBtn.addEventListener('click', convertToMilitrade);

  function startResearch(pathKey, tierIdx) {
    const emp = empires[0];
    if (!emp || !emp.alive) return;
    if (emp.activeTech) {
      showToast('Already researching a technology');
      return;
    }
    const path = TECH_TREE[pathKey];
    const t = path.tiers[tierIdx];
    if (!emp.techs) emp.techs = {};
    if (emp.techs[t.id]) return;
    if (tierIdx > 0 && !emp.techs[path.tiers[tierIdx - 1].id]) {
      showToast('Unlock previous tier first');
      return;
    }
    if (emp.credits < t.cost) {
      showToast(`Need ${t.cost} Cr`);
      return;
    }
    emp.credits -= t.cost;
    emp.activeTech = { id: t.id, path: pathKey, tier: tierIdx, name: t.name, timer: t.time, total: t.time };
    showToast(`Researching ${t.name} (${t.time}s)`);
    renderTechModal();
  }

  function renderTechModal() {
    const emp = empires[0];
    if (!emp) return;
    if (!emp.techs) emp.techs = {};
    let rcCount = 0;
    for (let i = 0; i < systems.length; i++) {
      if (systems[i].owner === 0 && systems[i].buildings.research) rcCount++;
    }
    const rSpeed = 1 + rcCount * 0.25;
    techStatusText.textContent = emp.activeTech
      ? `Researching: ${emp.activeTech.name} — ${Math.ceil(emp.activeTech.timer)}s left (${rSpeed.toFixed(2)}× speed, ${rcCount} lab${rcCount === 1 ? '' : 's'})`
      : `Credits: ${Math.floor(emp.credits)} | Research speed: ${rSpeed.toFixed(2)}× (${rcCount} lab${rcCount === 1 ? '' : 's'})`;

    techGrid.innerHTML = Object.entries(TECH_TREE)
      .map(([pathKey, path]) => {
        const cards = path.tiers
          .map((t, idx) => {
            const done = Boolean(emp.techs[t.id]);
            const active = emp.activeTech?.id === t.id;
            const prevDone = idx === 0 || Boolean(emp.techs[path.tiers[idx - 1].id]);
            const locked = !done && !active && (!prevDone || emp.credits < t.cost || Boolean(emp.activeTech));
            const border = done ? '#7ee787' : active ? '#38bdf8' : 'rgba(255,255,255,0.18)';
            return `<button class="tech-card" data-path="${pathKey}" data-tier="${idx}" ${done || active || locked ? 'disabled' : ''} style="width:100%;text-align:left;padding:8px 10px;margin-bottom:8px;background:rgba(34,34,38,0.92);border:1px solid ${border};color:#e6e6e6;font-family:inherit;cursor:${done || active || locked ? 'default' : 'pointer'};opacity:${done || active || prevDone ? 1 : 0.45};">
              <div style="display:flex;justify-content:space-between;font-size:12px;color:${done ? '#7ee787' : path.color};"><b>${idx + 1}. ${t.name}</b><span>${done ? 'DONE' : active ? Math.ceil(emp.activeTech.timer) + 's' : t.cost + ' Cr'}</span></div>
              <div style="font-size:11px;color:#b8b8b8;margin-top:3px;">${t.desc}${done || active ? '' : ' (' + t.time + 's)'}</div>
            </button>`;
          })
          .join('');
        return `<div><div style="font-size:13px;font-weight:bold;color:${path.color};margin-bottom:8px;text-align:center;">${path.name.toUpperCase()}</div>${cards}</div>`;
      })
      .join('');

    techGrid.querySelectorAll('.tech-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        startResearch(btn.dataset.path, parseInt(btn.dataset.tier, 10));
      });
    });
  }

  techBtn.addEventListener('click', () => {
    techOverlay.classList.toggle('hidden');
    if (!techOverlay.classList.contains('hidden')) renderTechModal();
  });

  helpBtn.addEventListener('click', () => {
    helpOverlay.classList.toggle('hidden');
  });
  helpOverlay.addEventListener('click', (e) => {
    if (e.target === helpOverlay) helpOverlay.classList.add('hidden');
  });
  techOverlay.addEventListener('click', (e) => {
    if (e.target === techOverlay) techOverlay.classList.add('hidden');
  });

  capitalBtn.addEventListener('click', () => {
    const cap = systems[empires[0]?.capitalId];
    if (cap) {
      cam.x = cap.x;
      cam.y = cap.y;
      cam.zoom = 1.05;
    }
  });

  surrenderBtn.addEventListener('click', () => {
    if (gameRunning && !gameOver && confirm('Are you sure you want to surrender?')) {
      endGame(false, 'You surrendered.');
    }
  });

  // Show background galaxy preview behind start screen
  generateGalaxy(570);
  requestAnimationFrame((t) => {
    lastTime = t;
    loop(t);
  });
})();
