/**
 * Visakhapatnam Ambulance Routing System - Frontend JavaScript
 * Handles graph visualization, API communication, and UI interactions.
 */

// ===== Global State =====
let graphData = null;
let currentPath = [];
let map = null; // Leaflet map instance
let mapPolylines = []; // Store drawn polylines
let mapMarkers = []; // Store drawn markers
let pathPolyline = null; // Store highlighted path polyline

// ===== API Base URL =====
const API_BASE = '/api';

// ===== DOM Elements =====
const elements = {
    startNode: document.getElementById('startNode'),
    endNode: document.getElementById('endNode'),
    traffic: document.getElementById('traffic'),
    algorithm: document.getElementById('algorithm'),
    findRouteBtn: document.getElementById('findRouteBtn'),
    clearBtn: document.getElementById('clearBtn'),
    mapContainer: document.getElementById('map'),
    resultsContainer: document.getElementById('resultsContainer'),
    pathDisplay: document.getElementById('pathDisplay'),
    pathSteps: document.getElementById('pathSteps'),
    algorithmDetails: document.getElementById('algorithmDetails'),
    errorToast: document.getElementById('errorToast'),
    errorMessage: document.getElementById('errorMessage'),
    successToast: document.getElementById('successToast'),
    successMessage: document.getElementById('successMessage')
};

// ===== Algorithm Information =====
const algorithmInfo = {
    BFS: {
        name: 'BFS (Breadth-First Search)',
        props: ['Complete: Yes', 'Optimal: Yes (unweighted)', 'Time: O(V+E)', 'Space: O(V)']
    },
    DFS: {
        name: 'DFS (Depth-First Search)',
        props: ['Complete: Yes', 'Optimal: No', 'Time: O(V+E)', 'Space: O(V)']
    },
    UCS: {
        name: 'UCS (Uniform Cost Search)',
        props: ['Complete: Yes', 'Optimal: Yes', 'Time: O(E log V)', 'Space: O(V)']
    },
    GREEDY: {
        name: 'Greedy Best-First Search',
        props: ['Complete: No', 'Optimal: No', 'Uses: h(n) only', 'Fast but suboptimal']
    },
    A_STAR: {
        name: 'A* Search',
        props: ['Complete: Yes', 'Optimal: Yes', 'Uses: f(n) = g(n) + h(n)', 'Best for weighted graphs']
    }
};

// ===== Initialization =====
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
});

async function initializeApp() {
    try {
        // Load graph data
        await loadGraph();

        // Set up event listeners
        setupEventListeners();

        // Initialize Map
        initMap();

        // Render initial graph
        renderGraph();

        console.log('Application initialized successfully');
    } catch (error) {
        console.error('Initialization failed:', error);
        showError('Failed to initialize application. Please refresh the page.');
    }
}

// ===== API Functions =====
async function loadGraph() {
    const response = await fetch(`${API_BASE}/graph`);
    if (!response.ok) {
        throw new Error('Failed to load graph data');
    }
    graphData = await response.json();

    // Populate node dropdowns
    populateNodeDropdowns();
}

async function runSimulation(startNode, endNode, traffic, algorithm) {
    const response = await fetch(`${API_BASE}/simulate`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            startNode,
            endNode,
            traffic,
            algorithm
        })
    });

    const result = await response.json();
    return result;
}

// ===== Event Listeners =====
function setupEventListeners() {
    // Find Route button
    elements.findRouteBtn.addEventListener('click', handleFindRoute);

    // Clear button
    elements.clearBtn.addEventListener('click', handleClearGraph);

    // Algorithm selection change
    elements.algorithm.addEventListener('change', updateAlgorithmInfo);

    // Initialize algorithm info
    updateAlgorithmInfo();
}

async function handleFindRoute() {
    const startNode = elements.startNode.value;
    const endNode = elements.endNode.value;
    const traffic = elements.traffic.value;
    const algorithm = elements.algorithm.value;

    // Validation
    if (!startNode || !endNode) {
        showError('Please select both start and end locations');
        return;
    }

    if (startNode === endNode) {
        showError('Start and end locations must be different');
        return;
    }

    // Show loading state
    setLoading(true);

    // Get start/end node data
    const startNodeData = graphData.nodes.find(n => n.id === startNode);
    const endNodeData = graphData.nodes.find(n => n.id === endNode);

    if (!startNodeData || !endNodeData) {
        showError('Invalid nodes selected');
        setLoading(false);
        return;
    }

    try {
        // Clear previous path
        if (pathPolyline) {
            map.removeControl(pathPolyline);
            pathPolyline = null;
        }

        const startTime = performance.now();

        // 🟢 PURE OSRM ROUTING - Bypass Java Backend API
        pathPolyline = L.Routing.control({
            waypoints: [
                L.latLng(startNodeData.y, startNodeData.x),
                L.latLng(endNodeData.y, endNodeData.x)
            ],
            router: L.Routing.osrmv1({
                serviceUrl: 'https://router.project-osrm.org/route/v1'
            }),
            lineOptions: {
                styles: [{ color: '#2563eb', opacity: 0.9, weight: 8, className: 'path-line' }]
            },
            addWaypoints: false,
            routeWhileDragging: false,
            fitSelectedRoutes: true,
            showAlternatives: false,
            createMarker: function () { return null; }
        }).addTo(map);

        // Hide default routing instruction panel
        pathPolyline.on('routesfound', function (e) {
            const container = pathPolyline.getContainer();
            if (container) {
                container.style.display = 'none';
            }

            const routes = e.routes;
            const route = routes[0]; // Shortest path found by OSRM

            const endTime = performance.now();
            const executionTimeMs = endTime - startTime;

            // Create a mock result object to populate the metrics dashboard
            const mockResult = {
                success: true,
                totalCost: route.summary.totalDistance / 1000, // meters to km
                executionTimeMs: executionTimeMs,
                nodesExplored: 'N/A (OSRM API)',
                algorithm: 'Real World Shortest Path (OSRM)',
                traffic: traffic,
                pathNames: [startNodeData.name, '...Real Roads...', endNodeData.name]
            };

            displayResults(mockResult);
            showSuccess('Real World Route found successfully!');
            setLoading(false);
        });

        pathPolyline.on('routingerror', function (e) {
            showError('OSRM API Error: Failed to find route.');
            displayFailure({});
            setLoading(false);
        });

    } catch (error) {
        console.error('Simulation error:', error);
        showError('An error occurred while finding the route');
        setLoading(false);
    }
}

function handleClearGraph() {
    currentPath = [];

    // Reset results display
    elements.resultsContainer.innerHTML = '<p class="placeholder-text">Run a simulation to see results</p>';
    elements.pathDisplay.style.display = 'none';
    elements.pathSteps.innerHTML = '';

    // Clear highlights on map
    if (pathPolyline) {
        map.removeControl(pathPolyline);
        pathPolyline = null;
    }

    // Reset marker styles
    mapMarkers.forEach(m => {
        const el = m.marker.getElement();
        if (el && el.querySelector('.node-circle')) {
            el.querySelector('.node-circle').style.stroke = 'white';
            el.querySelector('.node-circle').style.strokeWidth = '2px';
        }
    });
}

function updateAlgorithmInfo() {
    const algorithm = elements.algorithm.value;
    const info = algorithmInfo[algorithm];

    if (info) {
        elements.algorithmDetails.innerHTML = `
            <p><strong>${info.name}</strong></p>
            <ul>
                ${info.props.map(prop => `<li>${prop}</li>`).join('')}
            </ul>
        `;
    }
}

// ===== UI Functions =====
function populateNodeDropdowns() {
    const nodeOptions = graphData.nodes.map(node =>
        `<option value="${node.id}">${node.name} (${node.id})</option>`
    ).join('');

    elements.startNode.innerHTML = '<option value="">-- Select Start --</option>' + nodeOptions;
    elements.endNode.innerHTML = '<option value="">-- Select End --</option>' + nodeOptions;

    // Default: GIMSR as start (hospital)
    elements.startNode.value = 'G';
}

function setLoading(isLoading) {
    elements.findRouteBtn.disabled = isLoading;
    const btnText = elements.findRouteBtn.querySelector('.btn-text');
    const btnLoader = elements.findRouteBtn.querySelector('.btn-loader');

    if (isLoading) {
        btnText.style.display = 'none';
        btnLoader.style.display = 'inline';
    } else {
        btnText.style.display = 'inline';
        btnLoader.style.display = 'none';
    }
}

function displayResults(result) {
    elements.resultsContainer.innerHTML = `
        <div class="metric-card success">
            <div class="label">Total Path Cost</div>
            <div class="value">${result.totalCost.toFixed(2)}<span class="unit">units</span></div>
        </div>
        <div class="metric-card info">
            <div class="label">Execution Time</div>
            <div class="value">${result.executionTimeMs.toFixed(3)}<span class="unit">ms</span></div>
        </div>
        <div class="metric-card warning">
            <div class="label">Nodes Explored</div>
            <div class="value">${result.nodesExplored}<span class="unit">nodes</span></div>
        </div>
        <div class="metric-card info">
            <div class="label">Algorithm Used</div>
            <div class="value" style="font-size: 1rem;">${result.algorithm}</div>
        </div>
        <div class="metric-card">
            <div class="label">Traffic Condition</div>
            <div class="value" style="font-size: 1rem;">${result.traffic}</div>
        </div>
    `;

    // Display path
    elements.pathDisplay.style.display = 'block';
    elements.pathSteps.innerHTML = result.pathNames.map((name, index) => {
        const step = `<span class="path-step">${name}</span>`;
        const arrow = index < result.pathNames.length - 1 ? '<span class="path-arrow">→</span>' : '';
        return step + arrow;
    }).join('');
}

function displayFailure(result) {
    elements.resultsContainer.innerHTML = `
        <div class="metric-card" style="border-left-color: var(--error-color);">
            <div class="label">Status</div>
            <div class="value" style="font-size: 1rem; color: var(--error-color);">No Path Found</div>
        </div>
        <div class="metric-card warning">
            <div class="label">Nodes Explored</div>
            <div class="value">${result.nodesExplored || 0}<span class="unit">nodes</span></div>
        </div>
        <div class="metric-card info">
            <div class="label">Execution Time</div>
            <div class="value">${(result.executionTimeMs || 0).toFixed(3)}<span class="unit">ms</span></div>
        </div>
    `;
    elements.pathDisplay.style.display = 'none';
}

// ===== Map Integration (Leaflet) =====
function initMap() {
    if (!elements.mapContainer) return;

    // Visakhapatnam central coordinates
    const vizagCenter = [17.7292, 83.3150];

    map = L.map('map').setView(vizagCenter, 13);

    // Add OpenStreetMap tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);
}

function renderGraph() {
    if (!graphData || !map) return;

    // Clear existing map layers
    mapPolylines.forEach(pl => map.removeControl(pl));
    mapMarkers.forEach(m => map.removeLayer(m.marker));
    if (pathPolyline) {
        map.removeControl(pathPolyline);
    }

    mapPolylines = [];
    mapMarkers = [];
    pathPolyline = null;

    // Helper: Map node type to CSS color variable
    const getColorForType = (type) => {
        const t = type.toLowerCase();
        if (t === 'hospital') return 'var(--hospital-color)';
        if (t === 'junction' || t === 'bus terminal') return 'var(--junction-color)';
        if (t === 'residential') return 'var(--residential-color)';
        if (t === 'landmark') return 'var(--landmark-color)';
        return '#333';
    };

    // Note: We are now completely hiding the predefined Java backend edges 
    // to allow a clean view of the real world street network.

    // Draw Nodes (Markers using custom DivIcon)
    graphData.nodes.forEach(node => {
        const bgColor = getColorForType(node.type);

        // Create custom HTML for the marker to mimic the previous SVG style
        const html = `
            <div style="position: relative; text-align: center;">
                <div class="node-circle" style="
                    background-color: ${bgColor}; 
                    width: 24px; height: 24px; 
                    border-radius: 50%; 
                    border: 2px solid white;
                    display: flex; align-items: center; justify-content: center;
                    color: white; font-size: 10px; font-weight: bold;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                    margin: 0 auto;
                ">${node.id}</div>
                <div class="marker-label">${node.name}</div>
            </div>
        `;

        const customIcon = L.divIcon({
            className: 'custom-div-icon',
            html: html,
            iconSize: [100, 40], // Provide enough width for the label
            iconAnchor: [50, 12]   // Anchor at the center of the circle
        });

        // Add marker to map ([y, x])
        const marker = L.marker([node.y, node.x], { icon: customIcon }).addTo(map);

        // Add click listener to select node
        marker.on('click', () => {
            selectNode(node.id);
        });

        // Store marker for later highlighting
        mapMarkers.push({ id: node.id, marker: marker });
    });
}

function highlightPath(path) {
    if (!path || path.length < 2 || !map) return;

    currentPath = path;

    // Clear previous path
    if (pathPolyline) {
        map.removeControl(pathPolyline);
        pathPolyline = null;
    }

    // Reset marker highlights
    mapMarkers.forEach(m => {
        const el = m.marker.getElement();
        if (el && el.querySelector('.node-circle')) {
            el.querySelector('.node-circle').style.stroke = 'white';
            el.querySelector('.node-circle').style.strokeWidth = '2px';
        }
    });

    // Build coordinate array for the path (Routing machine waypoints)
    const waypoints = [];

    path.forEach(nodeId => {
        const node = graphData.nodes.find(n => n.id === nodeId);
        if (node) {
            waypoints.push(L.latLng(node.y, node.x));
        }

        // Highlight nodes in path
        const markerObj = mapMarkers.find(m => m.id === nodeId);
        if (markerObj) {
            const el = markerObj.marker.getElement();
            if (el && el.querySelector('.node-circle')) {
                el.querySelector('.node-circle').style.stroke = 'var(--path-color)';
                el.querySelector('.node-circle').style.strokeWidth = '4px';
            }
        }
    });

    // Draw glowing routing path spanning all nodes in the output
    pathPolyline = L.Routing.control({
        waypoints: waypoints,
        router: L.Routing.osrmv1({
            serviceUrl: 'https://router.project-osrm.org/route/v1'
        }),
        lineOptions: {
            styles: [{ color: '#2563eb', opacity: 0.9, weight: 8, className: 'path-line' }]
        },
        addWaypoints: false,
        routeWhileDragging: false,
        fitSelectedRoutes: true, // Auto pan/zoom map to fit path
        showAlternatives: false,
        createMarker: function () { return null; }
    }).addTo(map);

    // Hide default routing instruction panel
    pathPolyline.on('routesfound', function (e) {
        const container = pathPolyline.getContainer();
        if (container) {
            container.style.display = 'none';
        }
    });
}

function selectNode(nodeId) {
    // If start is not selected, set as start
    if (!elements.startNode.value) {
        elements.startNode.value = nodeId;
    } else if (!elements.endNode.value) {
        elements.endNode.value = nodeId;
    } else {
        // Both are selected, replace end
        elements.endNode.value = nodeId;
    }
}

// ===== Toast Notifications =====
function showError(message) {
    elements.errorMessage.textContent = message;
    elements.errorToast.style.display = 'flex';

    setTimeout(() => {
        hideToast();
    }, 5000);
}

function hideToast() {
    elements.errorToast.style.display = 'none';
}

function showSuccess(message) {
    elements.successMessage.textContent = message;
    elements.successToast.style.display = 'flex';

    setTimeout(() => {
        hideSuccessToast();
    }, 3000);
}

function hideSuccessToast() {
    elements.successToast.style.display = 'none';
}

// Make hide functions global for onclick handlers
window.hideToast = hideToast;
window.hideSuccessToast = hideSuccessToast;
