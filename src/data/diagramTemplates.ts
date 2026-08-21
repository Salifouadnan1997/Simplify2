export interface DiagramTemplate {
  id: string;
  name: string;
  domain: string;
  type: string;
  description: string;
  svg: string;
}

export const DIAGRAM_DOMAINS = [
  "Tous les domaines",
  "Informatique & Réseau",
  "Management & Agilité",
  "Logistique & Processus",
  "Marketing & Vente",
  "Finance & Comptabilité",
  "Ressources Humaines",
  "Qualité & Sécurité",
  "Éducation & Recherche",
  "Santé & Médecine",
  "Énergie & RSE"
] as const;

export const FIFTY_DIAGRAM_TEMPLATES: DiagramTemplate[] = [
  // ----------------------------------------------------
  // DOMAINE 1 : Informatique & Réseau (6 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-01",
    name: "Architecture Cloud & Microservices",
    domain: "Informatique & Réseau",
    type: "cloud-architecture",
    description: "Schéma d'architecture distribuée avec API Gateway, Microservices et Base de Données NoSQL.",
    svg: `<svg viewBox="0 0 320 200" width="100%" height="100%" style="overflow: visible;">
      <rect x="5" y="5" width="310" height="190" rx="12" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <rect x="25" y="75" width="60" height="50" rx="8" fill="#3b82f6" fill-opacity="0.2" stroke="#60a5fa" stroke-width="2"/>
      <text x="55" y="98" font-family="sans-serif" font-size="10" fill="#93c5fd" font-weight="bold" text-anchor="middle">Client App</text>
      <text x="55" y="112" font-family="sans-serif" font-size="8" fill="#cbd5e1" text-anchor="middle">Web / Mobile</text>
      
      <path d="M 85,100 L 115,100" stroke="#60a5fa" stroke-width="2" stroke-dasharray="3,3"/>
      
      <rect x="115" y="55" width="70" height="90" rx="8" fill="#1e1b4b" stroke="#818cf8" stroke-width="2"/>
      <text x="150" y="75" font-family="sans-serif" font-size="9" fill="#c7d2fe" font-weight="bold" text-anchor="middle">API GATEWAY</text>
      <line x1="125" y1="85" x2="175" y2="85" stroke="#4338ca" stroke-width="1"/>
      <text x="150" y="102" font-family="sans-serif" font-size="8" fill="#a5f3fc" text-anchor="middle">Auth & Rate Limit</text>
      <text x="150" y="125" font-family="sans-serif" font-size="8" fill="#a5f3fc" text-anchor="middle">Routing REST</text>

      <path d="M 185,80 L 215,55" stroke="#818cf8" stroke-width="2"/>
      <path d="M 185,100 L 215,100" stroke="#818cf8" stroke-width="2"/>
      <path d="M 185,120 L 215,145" stroke="#818cf8" stroke-width="2"/>

      <rect x="215" y="35" width="80" height="35" rx="6" fill="#065f46" stroke="#34d399" stroke-width="1.5"/>
      <text x="255" y="56" font-family="sans-serif" font-size="8" fill="#a7f3d0" font-weight="bold" text-anchor="middle">Service Auth</text>

      <rect x="215" y="82" width="80" height="35" rx="6" fill="#1e3a8a" stroke="#60a5fa" stroke-width="1.5"/>
      <text x="255" y="103" font-family="sans-serif" font-size="8" fill="#bfdbfe" font-weight="bold" text-anchor="middle">Service Orders</text>

      <rect x="215" y="128" width="80" height="35" rx="6" fill="#701a75" stroke="#f472b6" stroke-width="1.5"/>
      <text x="255" y="149" font-family="sans-serif" font-size="8" fill="#fbcfe8" font-weight="bold" text-anchor="middle">Service DB Cluster</text>
    </svg>`
  },
  {
    id: "diag-02",
    name: "Pipeline CI/CD DevOps",
    domain: "Informatique & Réseau",
    type: "cicd-pipeline",
    description: "Cycle continu du code source à la production : Code, Build, Test, Release, Deploy.",
    svg: `<svg viewBox="0 0 320 140" width="100%" height="100%" style="overflow: visible;">
      <rect x="5" y="5" width="310" height="130" rx="10" fill="#111827" stroke="#1f2937" stroke-width="2"/>
      
      <!-- Steps -->
      <g transform="translate(15, 40)">
        <!-- Step 1 -->
        <rect x="0" y="0" width="50" height="50" rx="25" fill="#1e3a8a" stroke="#3b82f6" stroke-width="2"/>
        <text x="25" y="28" font-family="sans-serif" font-size="9" fill="#ffffff" font-weight="bold" text-anchor="middle">CODE</text>
        
        <path d="M 52 25 L 63 25" stroke="#4b5563" stroke-width="2" marker-end="url(#arrow)"/>
        
        <!-- Step 2 -->
        <rect x="65" y="0" width="50" height="50" rx="25" fill="#365314" stroke="#84cc16" stroke-width="2"/>
        <text x="90" y="28" font-family="sans-serif" font-size="9" fill="#ffffff" font-weight="bold" text-anchor="middle">BUILD</text>

        <path d="M 117 25 L 128 25" stroke="#4b5563" stroke-width="2"/>

        <!-- Step 3 -->
        <rect x="130" y="0" width="50" height="50" rx="25" fill="#701a75" stroke="#e879f9" stroke-width="2"/>
        <text x="155" y="28" font-family="sans-serif" font-size="9" fill="#ffffff" font-weight="bold" text-anchor="middle">TEST</text>

        <path d="M 182 25 L 193 25" stroke="#4b5563" stroke-width="2"/>

        <!-- Step 4 -->
        <rect x="195" y="0" width="50" height="50" rx="25" fill="#7c2d12" stroke="#fb923c" stroke-width="2"/>
        <text x="220" y="28" font-family="sans-serif" font-size="8" fill="#ffffff" font-weight="bold" text-anchor="middle">RELEASE</text>

        <path d="M 247 25 L 258 25" stroke="#4b5563" stroke-width="2"/>

        <!-- Step 5 -->
        <rect x="260" y="0" width="50" height="50" rx="25" fill="#064e3b" stroke="#10b981" stroke-width="2"/>
        <text x="285" y="28" font-family="sans-serif" font-size="8" fill="#ffffff" font-weight="bold" text-anchor="middle">DEPLOY</text>
      </g>
      <text x="160" y="118" font-family="sans-serif" font-size="9" fill="#9ca3af" text-anchor="middle">Automatisation GitOps & Kubernetes Continuous Delivery</text>
    </svg>`
  },
  {
    id: "diag-03",
    name: "Diagramme de Séquence UML",
    domain: "Informatique & Réseau",
    type: "uml-sequence",
    description: "Interactions temporelles entre Utilisateur, Serveur Web, Service d'Auth et Base de données.",
    svg: `<svg viewBox="0 0 300 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="180" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
      
      <!-- Actors -->
      <rect x="10" y="15" width="60" height="25" rx="4" fill="#3b82f6" /><text x="40" y="31" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">User</text>
      <rect x="85" y="15" width="60" height="25" rx="4" fill="#0f172a" /><text x="115" y="31" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">App Web</text>
      <rect x="160" y="15" width="60" height="25" rx="4" fill="#8b5cf6" /><text x="190" y="31" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Auth API</text>
      <rect x="235" y="15" width="55" height="25" rx="4" fill="#10b981" /><text x="262" y="31" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">DB Sql</text>

      <!-- Lifelines -->
      <line x1="40" y1="40" x2="40" y2="165" stroke="#94a3b8" stroke-dasharray="3,3"/>
      <line x1="115" y1="40" x2="115" y2="165" stroke="#94a3b8" stroke-dasharray="3,3"/>
      <line x1="190" y1="40" x2="190" y2="165" stroke="#94a3b8" stroke-dasharray="3,3"/>
      <line x1="262" y1="40" x2="262" y2="165" stroke="#94a3b8" stroke-dasharray="3,3"/>

      <!-- Arrows -->
      <line x1="40" y1="65" x2="115" y2="65" stroke="#2563eb" stroke-width="1.5"/>
      <text x="77" y="60" font-size="7" fill="#1e40af" text-anchor="middle">1. POST /login</text>

      <line x1="115" y1="90" x2="190" y2="90" stroke="#7c3aed" stroke-width="1.5"/>
      <text x="152" y="85" font-size="7" fill="#6d28d9" text-anchor="middle">2. Verify Credentials</text>

      <line x1="190" y1="115" x2="262" y2="115" stroke="#059669" stroke-width="1.5"/>
      <text x="226" y="110" font-size="7" fill="#047857" text-anchor="middle">3. SELECT User</text>

      <line x1="262" y1="140" x2="40" y2="140" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="4,2"/>
      <text x="150" y="135" font-size="7" fill="#15803d" text-anchor="middle">4. JWT Token Response (200 OK)</text>
    </svg>`
  },
  {
    id: "diag-04",
    name: "Topologie Réseau LAN & Sécurité",
    domain: "Informatique & Réseau",
    type: "network-topology",
    description: "Modèle de sécurité réseau d'entreprise avec DMZ, Firewall, Switchs et Sous-réseaux.",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#0f172a" />
      <circle cx="40" cy="90" r="22" fill="#0284c7" stroke="#38bdf8" stroke-width="2"/>
      <text x="40" y="93" font-size="8" fill="#fff" font-weight="bold" text-anchor="middle">Internet</text>

      <line x1="62" y1="90" x2="100" y2="90" stroke="#38bdf8" stroke-width="2"/>

      <rect x="100" y="65" width="50" height="50" rx="6" fill="#dc2626" stroke="#f87171" stroke-width="2"/>
      <text x="125" y="88" font-size="8" fill="#fff" font-weight="bold" text-anchor="middle">Firewall</text>
      <text x="125" y="100" font-size="7" fill="#fca5a5" text-anchor="middle">DMZ</text>

      <line x1="125" y1="65" x2="125" y2="35" stroke="#ef4444" stroke-width="1.5"/>
      <rect x="95" y="10" width="60" height="25" rx="4" fill="#334155" stroke="#94a3b8"/><text x="125" y="26" font-size="7" fill="#f8fafc" text-anchor="middle">Serveur Web Public</text>

      <line x1="150" y1="90" x2="190" y2="90" stroke="#22c55e" stroke-width="2"/>

      <rect x="190" y="70" width="50" height="40" rx="4" fill="#1e293b" stroke="#475569" stroke-width="2"/>
      <text x="215" y="93" font-size="8" fill="#a7f3d0" font-weight="bold" text-anchor="middle">Switch L3</text>

      <line x1="240" y1="80" x2="270" y2="50" stroke="#a7f3d0" stroke-width="1.5"/>
      <rect x="270" y="38" width="45" height="24" rx="4" fill="#0284c7"/><text x="292" y="53" font-size="7" fill="#fff" text-anchor="middle">VLAN 10</text>

      <line x1="240" y1="100" x2="270" y2="130" stroke="#a7f3d0" stroke-width="1.5"/>
      <rect x="270" y="118" width="45" height="24" rx="4" fill="#7c3aed"/><text x="292" y="133" font-size="7" fill="#fff" text-anchor="middle">VLAN 20</text>
    </svg>`
  },
  {
    id: "diag-05",
    name: "Diagramme Entité-Association (ERD)",
    domain: "Informatique & Réseau",
    type: "erd-database",
    description: "Modèle relationnel des données : Utilisateurs, Commandes et Produits (1:N & N:M).",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#1e1b4b" />
      <!-- Entity 1 -->
      <rect x="15" y="25" width="85" height="130" rx="6" fill="#312e81" stroke="#6366f1" stroke-width="2"/>
      <rect x="15" y="25" width="85" height="25" fill="#4338ca" border-top-left-radius="6" border-top-right-radius="6"/>
      <text x="57" y="41" font-size="9" fill="#fff" font-weight="bold" text-anchor="middle">USERS</text>
      <text x="23" y="65" font-size="8" fill="#a5f3fc">🔑 id (INT)</text>
      <text x="23" y="85" font-size="8" fill="#c7d2fe">email (VARCHAR)</text>
      <text x="23" y="105" font-size="8" fill="#c7d2fe">password_hash</text>
      <text x="23" y="125" font-size="8" fill="#c7d2fe">created_at</text>

      <path d="M 100 65 L 135 65 L 135 90 L 145 90" stroke="#818cf8" stroke-width="2"/>
      <text x="122" y="60" font-size="8" fill="#a5b4fc">1</text>
      <text x="138" y="85" font-size="8" fill="#a5b4fc">N</text>

      <!-- Entity 2 -->
      <rect x="145" y="25" width="85" height="130" rx="6" fill="#312e81" stroke="#818cf8" stroke-width="2"/>
      <rect x="145" y="25" width="85" height="25" fill="#4f46e5"/>
      <text x="187" y="41" font-size="9" fill="#fff" font-weight="bold" text-anchor="middle">ORDERS</text>
      <text x="153" y="65" font-size="8" fill="#a5f3fc">🔑 id (INT)</text>
      <text x="153" y="85" font-size="8" fill="#fb7185">🔗 user_id (FK)</text>
      <text x="153" y="105" font-size="8" fill="#c7d2fe">total_amount</text>
      <text x="153" y="125" font-size="8" fill="#c7d2fe">status</text>

      <!-- Entity 3 -->
      <rect x="250" y="25" width="60" height="130" rx="6" fill="#312e81" stroke="#a7f3d0" stroke-width="1.5"/>
      <text x="280" y="41" font-size="9" fill="#34d399" font-weight="bold" text-anchor="middle">ITEMS</text>
      <line x1="230" y1="90" x2="250" y2="90" stroke="#34d399" stroke-width="2"/>
    </svg>`
  },
  {
    id: "diag-06",
    name: "Diagramme de Classes UML (OO)",
    domain: "Informatique & Réseau",
    type: "uml-class",
    description: "Structure de programmation orientée objet avec Héritage et Encapsulation.",
    svg: `<svg viewBox="0 0 300 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="170" rx="8" fill="#f1f5f9" stroke="#cbd5e1"/>
      
      <!-- Parent Class -->
      <rect x="90" y="10" width="120" height="60" rx="4" fill="#ffffff" stroke="#2563eb" stroke-width="2"/>
      <rect x="90" y="10" width="120" height="20" fill="#dbeafe"/>
      <text x="150" y="24" font-size="9" fill="#1e40af" font-weight="bold" text-anchor="middle">«Abstract» Vehicle</text>
      <text x="96" y="42" font-size="7" fill="#334155">+ brand: String</text>
      <text x="96" y="55" font-size="7" fill="#334155">+ startEngine(): void</text>

      <!-- Inherit arrows -->
      <path d="M 70 100 L 70 80 L 150 80 L 150 70" fill="none" stroke="#64748b" stroke-width="1.5"/>
      <path d="M 230 100 L 230 80 L 150 80" fill="none" stroke="#64748b" stroke-width="1.5"/>

      <!-- Child Class 1 -->
      <rect x="20" y="100" width="100" height="55" rx="4" fill="#ffffff" stroke="#16a34a" stroke-width="2"/>
      <rect x="20" y="100" width="100" height="18" fill="#dcfce7"/>
      <text x="70" y="112" font-size="8" fill="#166534" font-weight="bold" text-anchor="middle">Car</text>
      <text x="26" y="130" font-size="7" fill="#334155">- doorsCount: int</text>
      <text x="26" y="143" font-size="7" fill="#334155">+ openTrunk()</text>

      <!-- Child Class 2 -->
      <rect x="180" y="100" width="100" height="55" rx="4" fill="#ffffff" stroke="#d97706" stroke-width="2"/>
      <rect x="180" y="100" width="100" height="18" fill="#fef3c7"/>
      <text x="230" y="112" font-size="8" fill="#92400e" font-weight="bold" text-anchor="middle">ElectricBike</text>
      <text x="186" y="130" font-size="7" fill="#334155">- batteryLevel: float</text>
      <text x="186" y="143" font-size="7" fill="#334155">+ charge()</text>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 2 : Management & Agilité (6 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-07",
    name: "Sprint Agile & Framework Scrum",
    domain: "Management & Agilité",
    type: "scrum-sprint",
    description: "Cycle de développement itératif Scrum de 2 à 4 semaines avec cérémonies.",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#0f172a"/>
      <!-- Backlog -->
      <rect x="15" y="50" width="60" height="80" rx="6" fill="#1e293b" stroke="#3b82f6" stroke-width="1.5"/>
      <text x="45" y="70" font-size="9" fill="#93c5fd" font-weight="bold" text-anchor="middle">Product</text>
      <text x="45" y="82" font-size="9" fill="#93c5fd" font-weight="bold" text-anchor="middle">Backlog</text>
      <rect x="25" y="95" width="40" height="8" rx="2" fill="#3b82f6"/>
      <rect x="25" y="107" width="40" height="8" rx="2" fill="#3b82f6" fill-opacity="0.6"/>

      <!-- Arrow -->
      <line x1="75" y1="90" x2="105" y2="90" stroke="#60a5fa" stroke-width="2"/>

      <!-- Loop Sprint -->
      <path d="M 130 90 A 40 40 0 1 1 200 120 L 195 105" fill="none" stroke="#10b981" stroke-width="4" stroke-linecap="round"/>
      <polygon points="190,125 210,125 200,105" fill="#10b981"/>
      <text x="165" y="85" font-size="11" fill="#34d399" font-weight="bold" text-anchor="middle">SPRINT</text>
      <text x="165" y="100" font-size="8" fill="#a7f3d0" text-anchor="middle">2 à 4 semaines</text>

      <!-- Daily -->
      <circle cx="165" cy="35" r="20" fill="#f59e0b" fill-opacity="0.2" stroke="#fbbf24" stroke-width="2"/>
      <text x="165" y="38" font-size="8" fill="#fef3c7" font-weight="bold" text-anchor="middle">Daily 15m</text>

      <!-- Increment -->
      <line x1="215" y1="90" x2="250" y2="90" stroke="#10b981" stroke-width="2"/>
      <rect x="250" y="65" width="55" height="50" rx="6" fill="#065f46" stroke="#34d399" stroke-width="2"/>
      <text x="277" y="88" font-size="8" fill="#fff" font-weight="bold" text-anchor="middle">Incrément</text>
      <text x="277" y="100" font-size="7" fill="#a7f3d0" text-anchor="middle">Livrable</text>
    </svg>`
  },
  {
    id: "diag-08",
    name: "Matrice d'Eisenhower (Priorités)",
    domain: "Management & Agilité",
    type: "eisenhower-matrix",
    description: "Classement des tâches selon l'Urgence et l'Importance (Faire, Planifier, Délégué, Éliminer).",
    svg: `<svg viewBox="0 0 280 200" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="200" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <!-- Quadrants -->
      <rect x="35" y="25" width="115" height="75" rx="6" fill="#fee2e2" stroke="#ef4444" stroke-width="1.5"/>
      <text x="92" y="45" font-size="10" fill="#991b1b" font-weight="bold" text-anchor="middle">1. FAIRE (Urgent)</text>
      <text x="92" y="65" font-size="8" fill="#7f1d1d" text-anchor="middle">A traiter immédiatement</text>

      <rect x="155" y="25" width="115" height="75" rx="6" fill="#dbeafe" stroke="#3b82f6" stroke-width="1.5"/>
      <text x="212" y="45" font-size="10" fill="#1e40af" font-weight="bold" text-anchor="middle">2. PLANIFIER</text>
      <text x="212" y="65" font-size="8" fill="#1e3a8a" text-anchor="middle">Important, non urgent</text>

      <rect x="35" y="105" width="115" height="75" rx="6" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.5"/>
      <text x="92" y="125" font-size="10" fill="#92400e" font-weight="bold" text-anchor="middle">3. DÉLÉGUER</text>
      <text x="92" y="145" font-size="8" fill="#78350f" text-anchor="middle">Urgent, non important</text>

      <rect x="155" y="105" width="115" height="75" rx="6" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.5"/>
      <text x="212" y="125" font-size="10" fill="#475569" font-weight="bold" text-anchor="middle">4. ÉLIMINER</text>
      <text x="212" y="145" font-size="8" fill="#334155" text-anchor="middle">Ni urgent ni important</text>

      <!-- Axes -->
      <text x="92" y="15" font-size="8" fill="#64748b" font-weight="bold" text-anchor="middle">URGENT</text>
      <text x="212" y="15" font-size="8" fill="#64748b" font-weight="bold" text-anchor="middle">NON URGENT</text>
    </svg>`
  },
  {
    id: "diag-09",
    name: "Matrice BCG (Portefeuille Produits)",
    domain: "Management & Agilité",
    type: "bcg-matrix",
    description: "Analyse stratégique : Étoiles, Vaches à lait, Dilemmes et Poids morts.",
    svg: `<svg viewBox="0 0 280 200" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="200" rx="8" fill="#0f172a" />
      <rect x="30" y="30" width="110" height="75" rx="6" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.5"/>
      <text x="85" y="55" font-size="16" text-anchor="middle">⭐</text>
      <text x="85" y="75" font-size="10" fill="#c7d2fe" font-weight="bold" text-anchor="middle">ÉTOILES</text>

      <rect x="145" y="30" width="110" height="75" rx="6" fill="#312e81" stroke="#a7f3d0" stroke-width="1.5"/>
      <text x="200" y="55" font-size="16" text-anchor="middle">❓</text>
      <text x="200" y="75" font-size="10" fill="#a7f3d0" font-weight="bold" text-anchor="middle">DILEMMES</text>

      <rect x="30" y="110" width="110" height="75" rx="6" fill="#064e3b" stroke="#34d399" stroke-width="1.5"/>
      <text x="85" y="135" font-size="16" text-anchor="middle">🐮</text>
      <text x="85" y="155" font-size="10" fill="#a7f3d0" font-weight="bold" text-anchor="middle">VACHES À LAIT</text>

      <rect x="145" y="110" width="110" height="75" rx="6" fill="#451a03" stroke="#f97316" stroke-width="1.5"/>
      <text x="200" y="135" font-size="16" text-anchor="middle">🐶</text>
      <text x="200" y="155" font-size="10" fill="#fed7aa" font-weight="bold" text-anchor="middle">POIDS MORTS</text>

      <text x="140" y="18" font-size="8" fill="#94a3b8" text-anchor="middle">Part de marché relative ➔</text>
    </svg>`
  },
  {
    id: "diag-10",
    name: "Analyse PESTEL Environnementale",
    domain: "Management & Agilité",
    type: "pestel-analysis",
    description: "6 facteurs macro-environnementaux : Politique, Économique, Sociologique, Tech, Écologique, Légal.",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
      <g transform="translate(10, 15)">
        <rect x="0" y="0" width="95" height="68" rx="6" fill="#dbeafe" stroke="#3b82f6"/>
        <text x="10" y="20" font-size="10" fill="#1e40af" font-weight="bold">🏛️ Politique</text>
        <text x="10" y="38" font-size="7" fill="#1e3a8a">Stabilité, taxes, aides</text>

        <rect x="102" y="0" width="95" height="68" rx="6" fill="#dcfce7" stroke="#22c55e"/>
        <text x="112" y="20" font-size="10" fill="#166534" font-weight="bold">📈 Économie</text>
        <text x="112" y="38" font-size="7" fill="#14532d">Inflation, taux, PIB</text>

        <rect x="204" y="0" width="95" height="68" rx="6" fill="#fce7f3" stroke="#ec4899"/>
        <text x="214" y="20" font-size="10" fill="#9d174d" font-weight="bold">👥 Social</text>
        <text x="214" y="38" font-size="7" fill="#831843">Démographie, modes</text>

        <rect x="0" y="78" width="95" height="68" rx="6" fill="#fef3c7" stroke="#f59e0b"/>
        <text x="10" y="98" font-size="10" fill="#92400e" font-weight="bold">💻 Tech</text>
        <text x="10" y="116" font-size="7" fill="#78350f">Innovation, IA, brevets</text>

        <rect x="102" y="78" width="95" height="68" rx="6" fill="#ccfbf1" stroke="#14b8a6"/>
        <text x="112" y="98" font-size="10" fill="#115e59" font-weight="bold">🌱 Écologie</text>
        <text x="112" y="116" font-size="7" fill="#134e4a">Climat, RSE, énergie</text>

        <rect x="204" y="78" width="95" height="68" rx="6" fill="#f3e8ff" stroke="#a855f7"/>
        <text x="214" y="98" font-size="10" fill="#6b21a8" font-weight="bold">⚖️ Légal</text>
        <text x="214" y="116" font-size="7" fill="#581c87">RGPD, droit du travail</text>
      </g>
    </svg>`
  },
  {
    id: "diag-11",
    name: "Les 5 Forces de Porter",
    domain: "Management & Agilité",
    type: "porter-five-forces",
    description: "Évaluation de l'intensité concurrentielle et de l'attractivité d'un secteur.",
    svg: `<svg viewBox="0 0 300 200" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="200" rx="8" fill="#0f172a"/>
      <!-- Center -->
      <rect x="100" y="70" width="100" height="60" rx="8" fill="#dc2626" stroke="#f87171" stroke-width="2"/>
      <text x="150" y="95" font-size="9" fill="#fff" font-weight="bold" text-anchor="middle">Rivalité entre</text>
      <text x="150" y="110" font-size="9" fill="#fff" font-weight="bold" text-anchor="middle">Concurrents</text>

      <!-- Top -->
      <rect x="100" y="10" width="100" height="40" rx="6" fill="#1e293b" stroke="#38bdf8"/>
      <text x="150" y="32" font-size="8" fill="#38bdf8" text-anchor="middle">Nouveaux Entrants</text>

      <!-- Bottom -->
      <rect x="100" y="150" width="100" height="40" rx="6" fill="#1e293b" stroke="#38bdf8"/>
      <text x="150" y="172" font-size="8" fill="#38bdf8" text-anchor="middle">Produits Substituts</text>

      <!-- Left -->
      <rect x="10" y="70" width="75" height="60" rx="6" fill="#1e293b" stroke="#fbbf24"/>
      <text x="47" y="98" font-size="8" fill="#fbbf24" text-anchor="middle">Pouvoir</text>
      <text x="47" y="110" font-size="8" fill="#fbbf24" text-anchor="middle">Fournisseurs</text>

      <!-- Right -->
      <rect x="215" y="70" width="75" height="60" rx="6" fill="#1e293b" stroke="#fbbf24"/>
      <text x="252" y="98" font-size="8" fill="#fbbf24" text-anchor="middle">Pouvoir</text>
      <text x="252" y="110" font-size="8" fill="#fbbf24" text-anchor="middle">Clients</text>
    </svg>`
  },
  {
    id: "diag-12",
    name: "Matrice RACI des Rôles",
    domain: "Management & Agilité",
    type: "raci-matrix",
    description: "Répartition des responsabilités : Réalisateur, Approbateur, Consulté, Informé.",
    svg: `<svg viewBox="0 0 300 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 15)">
        <!-- Table Header -->
        <rect x="0" y="0" width="270" height="25" fill="#1e293b" rx="4"/>
        <text x="40" y="16" fill="#fff" font-size="8" font-weight="bold">Tâche / Rôle</text>
        <text x="130" y="16" fill="#fff" font-size="8" font-weight="bold">Chef Projet</text>
        <text x="180" y="16" fill="#fff" font-size="8" font-weight="bold">Dev Lead</text>
        <text x="230" y="16" fill="#fff" font-size="8" font-weight="bold">Client</text>

        <!-- Row 1 -->
        <line x1="0" y1="55" x2="270" y2="55" stroke="#e2e8f0"/>
        <text x="10" y="45" font-size="8" fill="#334155">1. Spécifications</text>
        <circle cx="145" cy="42" r="10" fill="#dcfce7"/><text x="145" y="45" font-size="9" fill="#15803d" font-weight="bold" text-anchor="middle">A</text>
        <circle cx="192" cy="42" r="10" fill="#dbeafe"/><text x="192" y="45" font-size="9" fill="#1d4ed8" font-weight="bold" text-anchor="middle">R</text>
        <circle cx="240" cy="42" r="10" fill="#fef3c7"/><text x="240" y="45" font-size="9" fill="#b45309" font-weight="bold" text-anchor="middle">C</text>

        <!-- Row 2 -->
        <line x1="0" y1="90" x2="270" y2="90" stroke="#e2e8f0"/>
        <text x="10" y="80" font-size="8" fill="#334155">2. Développement</text>
        <circle cx="145" cy="77" r="10" fill="#f1f5f9"/><text x="145" y="80" font-size="9" fill="#64748b" font-weight="bold" text-anchor="middle">I</text>
        <circle cx="192" cy="77" r="10" fill="#dcfce7"/><text x="192" y="80" font-size="9" fill="#15803d" font-weight="bold" text-anchor="middle">A</text>
        <circle cx="240" cy="77" r="10" fill="#f1f5f9"/><text x="240" y="80" font-size="9" fill="#64748b" font-weight="bold" text-anchor="middle">I</text>

        <!-- Row 3 -->
        <text x="10" y="115" font-size="8" fill="#334155">3. Recette finale</text>
        <circle cx="145" cy="112" r="10" fill="#dbeafe"/><text x="145" y="115" font-size="9" fill="#1d4ed8" font-weight="bold" text-anchor="middle">R</text>
        <circle cx="192" cy="112" r="10" fill="#fef3c7"/><text x="192" y="115" font-size="9" fill="#b45309" font-weight="bold" text-anchor="middle">C</text>
        <circle cx="240" cy="112" r="10" fill="#dcfce7"/><text x="240" y="115" font-size="9" fill="#15803d" font-weight="bold" text-anchor="middle">A</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 3 : Logistique & Processus (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-13",
    name: "Chaîne de Valeur de Porter",
    domain: "Logistique & Processus",
    type: "value-chain",
    description: "Analyse des activités principales et de soutien génératrices de marge d'entreprise.",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#0f172a" />
      <g transform="translate(10, 15)">
        <!-- Support Activities -->
        <rect x="0" y="0" width="240" height="25" rx="3" fill="#1e293b" stroke="#334155"/><text x="10" y="16" fill="#94a3b8" font-size="7">Infrastructures de l'entreprise</text>
        <rect x="0" y="28" width="240" height="25" rx="3" fill="#1e293b" stroke="#334155"/><text x="10" y="44" fill="#94a3b8" font-size="7">Gestion des Ressources Humaines</text>
        <rect x="0" y="56" width="240" height="25" rx="3" fill="#1e293b" stroke="#334155"/><text x="10" y="72" fill="#94a3b8" font-size="7">Développement Technologique</text>

        <!-- Primary Activities -->
        <rect x="0" y="90" width="45" height="60" rx="4" fill="#1e3a8a"/><text x="22" y="122" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Logistique Entrante</text>
        <rect x="48" y="90" width="45" height="60" rx="4" fill="#065f46"/><text x="70" y="122" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Production / Ops</text>
        <rect x="96" y="90" width="45" height="60" rx="4" fill="#1e3a8a"/><text x="118" y="122" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Logistique Sortante</text>
        <rect x="144" y="90" width="45" height="60" rx="4" fill="#854d0e"/><text x="166" y="122" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Marketing Ventes</text>
        <rect x="192" y="90" width="48" height="60" rx="4" fill="#701a75"/><text x="216" y="122" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Services</text>

        <!-- Margin Triangle -->
        <polygon points="248,0 300,75 248,150" fill="#3b82f6"/>
        <text x="268" y="80" fill="#fff" font-size="9" font-weight="bold" text-anchor="middle">MARGE</text>
      </g>
    </svg>`
  },
  {
    id: "diag-14",
    name: "Carte des Flux de Valeur VSM (Lean)",
    domain: "Logistique & Processus",
    type: "vsm-lean",
    description: "Value Stream Mapping : Identification des temps à valeur ajoutée et des gaspillages.",
    svg: `<svg viewBox="0 0 320 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="170" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="120" y="10" width="80" height="30" rx="4" fill="#1e293b"/><text x="160" y="28" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Contrôle Prod.</text>

      <!-- Flow Boxes -->
      <rect x="10" y="70" width="55" height="40" rx="4" fill="#dbeafe" stroke="#2563eb"/><text x="37" y="93" fill="#1e40af" font-size="8" text-anchor="middle">Fournisseur</text>
      <rect x="95" y="70" width="55" height="40" rx="4" fill="#dcfce7" stroke="#16a34a"/><text x="122" y="93" fill="#166534" font-size="8" text-anchor="middle">Usinage</text>
      <rect x="180" y="70" width="55" height="40" rx="4" fill="#dcfce7" stroke="#16a34a"/><text x="207" y="93" fill="#166534" font-size="8" text-anchor="middle">Assemblage</text>
      <rect x="255" y="70" width="55" height="40" rx="4" fill="#fef3c7" stroke="#d97706"/><text x="282" y="93" fill="#92400e" font-size="8" text-anchor="middle">Client</text>

      <!-- Lead time line -->
      <path d="M 10 140 L 70 140 L 70 155 L 130 155 L 130 140 L 210 140 L 210 155 L 280 155" fill="none" stroke="#0f172a" stroke-width="2"/>
      <text x="160" y="132" font-size="8" fill="#64748b" text-anchor="middle">Temps de traversée (Lead Time) : 4.2 Jours</text>
    </svg>`
  },
  {
    id: "diag-15",
    name: "Méthode des 5S (Excellence Opérationnelle)",
    domain: "Logistique & Processus",
    type: "lean-5s",
    description: "Démarche d'organisation d'atelier : Seiri, Seiton, Seiso, Seiketsu, Shitsuke.",
    svg: `<svg viewBox="0 0 300 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="180" rx="8" fill="#0f172a" />
      <g transform="translate(20, 20)">
        <circle cx="130" cy="70" r="65" fill="none" stroke="#334155" stroke-width="12"/>
        
        <circle cx="130" cy="10" r="18" fill="#2563eb"/><text x="130" y="14" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">1. Seiri</text>
        <circle cx="185" cy="45" r="18" fill="#16a34a"/><text x="185" y="49" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">2. Seiton</text>
        <circle cx="170" cy="110" r="18" fill="#d97706"/><text x="170" y="114" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">3. Seiso</text>
        <circle cx="90" cy="110" r="18" fill="#9333ea"/><text x="90" y="114" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">4. Seiketsu</text>
        <circle cx="75" cy="45" r="18" fill="#dc2626"/><text x="75" y="49" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">5. Shitsuke</text>

        <text x="130" y="73" fill="#f8fafc" font-size="10" font-weight="bold" text-anchor="middle">LEAN 5S</text>
      </g>
    </svg>`
  },
  {
    id: "diag-16",
    name: "Diagramme de GANTT de Projet",
    domain: "Logistique & Processus",
    type: "gantt-chart",
    description: "Planning temporel des jalons, tâches et dépendances d'un projet industriel.",
    svg: `<svg viewBox="0 0 320 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(10, 15)">
        <!-- Timeline header -->
        <rect x="80" y="0" width="220" height="20" fill="#f1f5f9" rx="4"/>
        <text x="115" y="13" font-size="8" fill="#64748b">Semaine 1</text>
        <text x="180" y="13" font-size="8" fill="#64748b">Semaine 2</text>
        <text x="245" y="13" font-size="8" fill="#64748b">Semaine 3</text>

        <!-- Rows -->
        <text x="0" y="42" font-size="8" fill="#334155" font-weight="bold">Étude</text>
        <rect x="80" y="32" width="70" height="16" rx="8" fill="#3b82f6"/>

        <text x="0" y="72" font-size="8" fill="#334155" font-weight="bold">Conception</text>
        <rect x="130" y="62" width="80" height="16" rx="8" fill="#10b981"/>

        <text x="0" y="102" font-size="8" fill="#334155" font-weight="bold">Tests</text>
        <rect x="190" y="92" width="60" height="16" rx="8" fill="#f59e0b"/>

        <text x="0" y="132" font-size="8" fill="#334155" font-weight="bold">Déploiement</text>
        <rect x="240" y="122" width="50" height="16" rx="8" fill="#8b5cf6"/>
      </g>
    </svg>`
  },
  {
    id: "diag-17",
    name: "Processus Approvisionnement & Stock",
    domain: "Logistique & Processus",
    type: "supply-chain-flow",
    description: "Gestion du stock de sécurité, point de commande et réapprovisionnement.",
    svg: `<svg viewBox="0 0 300 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="160" rx="8" fill="#0f172a" />
      <g transform="translate(20, 20)">
        <path d="M 10 10 L 10 110 L 260 110" stroke="#94a3b8" stroke-width="2"/>
        <!-- Sawtooth stock curve -->
        <path d="M 10 20 L 70 100 L 70 20 L 130 100 L 130 20 L 190 100 L 190 20 L 250 100" fill="none" stroke="#38bdf8" stroke-width="2"/>
        
        <!-- Safety stock line -->
        <line x1="10" y1="80" x2="260" y2="80" stroke="#ef4444" stroke-dasharray="4,4" stroke-width="1.5"/>
        <text x="180" y="75" font-size="8" fill="#fca5a5">Stock de Sécurité</text>

        <text x="130" y="130" font-size="8" fill="#94a3b8" text-anchor="middle">Temps / Cycles de Commande</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 4 : Marketing & Vente (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-18",
    name: "Entonnoir de Conversion Marketing (AIDA)",
    domain: "Marketing & Vente",
    type: "marketing-funnel",
    description: "4 étapes clés : Attention, Intérêt, Désir, Action pour transformer les prospects.",
    svg: `<svg viewBox="0 0 300 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="180" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
      <g transform="translate(30, 15)">
        <polygon points="0,0 240,0 200,35 40,35" fill="#3b82f6"/>
        <text x="120" y="22" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">ATTENTION (Notoriété)</text>

        <polygon points="42,38 198,38 165,73 75,73" fill="#10b981"/>
        <text x="120" y="60" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">INTÉRÊT (Engagement)</text>

        <polygon points="77,76 163,76 138,111 102,111" fill="#f59e0b"/>
        <text x="120" y="98" fill="#fff" font-size="9" font-weight="bold" text-anchor="middle">DÉSIR</text>

        <polygon points="104,114 136,114 125,145 115,145" fill="#ef4444"/>
        <text x="120" y="134" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">ACTION</text>
      </g>
    </svg>`
  },
  {
    id: "diag-19",
    name: "Carte du Parcours Client (Customer Journey)",
    domain: "Marketing & Vente",
    type: "customer-journey",
    description: "Expérience utilisateur & points de contact de la découverte à la fidélisation.",
    svg: `<svg viewBox="0 0 320 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="170" rx="8" fill="#0f172a" />
      <g transform="translate(15, 20)">
        <path d="M 20 60 Q 80 10 140 70 T 260 40" fill="none" stroke="#f472b6" stroke-width="3"/>
        
        <circle cx="20" cy="60" r="12" fill="#3b82f6"/><text x="20" y="64" fill="#fff" font-size="8" text-anchor="middle">1</text>
        <text x="20" y="85" fill="#93c5fd" font-size="7" text-anchor="middle">Découverte</text>

        <circle cx="90" cy="35" r="12" fill="#10b981"/><text x="90" y="39" fill="#fff" font-size="8" text-anchor="middle">2</text>
        <text x="90" y="110" fill="#a7f3d0" font-size="7" text-anchor="middle">Évaluation</text>

        <circle cx="170" cy="65" r="12" fill="#f59e0b"/><text x="170" y="69" fill="#fff" font-size="8" text-anchor="middle">3</text>
        <text x="170" y="90" fill="#fde68a" font-size="7" text-anchor="middle">Achat</text>

        <circle cx="260" cy="40" r="12" fill="#ec4899"/><text x="260" y="44" fill="#fff" font-size="8" text-anchor="middle">4</text>
        <text x="260" y="65" fill="#fbcfe8" font-size="7" text-anchor="middle">Fidélité</text>
      </g>
    </svg>`
  },
  {
    id: "diag-20",
    name: "Pyramide de Maslow (Besoins)",
    domain: "Marketing & Vente",
    type: "maslow-pyramid",
    description: "Hiérarchie des besoins humains appliquée aux comportements de consommation.",
    svg: `<svg viewBox="0 0 280 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="180" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(20, 10)">
        <polygon points="120,0 145,30 95,30" fill="#8b5cf6"/>
        <text x="120" y="22" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Accomplissement</text>

        <polygon points="93,33 147,33 170,65 70,65" fill="#3b82f6"/>
        <text x="120" y="52" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Estime de soi</text>

        <polygon points="68,68 172,68 195,100 45,100" fill="#10b981"/>
        <text x="120" y="87" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Appartenance / Social</text>

        <polygon points="43,103 197,103 220,135 20,135" fill="#f59e0b"/>
        <text x="120" y="122" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Sécurité</text>

        <polygon points="18,138 222,138 240,165 0,165" fill="#ef4444"/>
        <text x="120" y="155" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Physiologique (Base)</text>
      </g>
    </svg>`
  },
  {
    id: "diag-21",
    name: "Roue du Content Marketing",
    domain: "Marketing & Vente",
    type: "content-wheel",
    description: "Écosystème de stratégie de contenu omnicanal (Social, Blog, SEO, Emailing, Vidéo).",
    svg: `<svg viewBox="0 0 280 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="180" rx="8" fill="#0f172a"/>
      <g transform="translate(140, 90)">
        <circle cx="0" cy="0" r="35" fill="#3b82f6"/><text x="0" y="4" fill="#fff" font-size="9" font-weight="bold" text-anchor="middle">BRAND</text>
        
        <circle cx="-75" cy="-35" r="22" fill="#10b981"/><text x="-75" y="-31" fill="#fff" font-size="7" text-anchor="middle">SEO Blog</text>
        <circle cx="75" cy="-35" r="22" fill="#f59e0b"/><text x="75" y="-31" fill="#fff" font-size="7" text-anchor="middle">Social Ads</text>
        <circle cx="-75" cy="35" r="22" fill="#ec4899"/><text x="-75" y="39" fill="#fff" font-size="7" text-anchor="middle">Emailing</text>
        <circle cx="75" cy="35" r="22" fill="#8b5cf6"/><text x="75" y="39" fill="#fff" font-size="7" text-anchor="middle">Vidéo Pod</text>
      </g>
    </svg>`
  },
  {
    id: "diag-22",
    name: "Pipeline de Vente & Lead Scoring",
    domain: "Marketing & Vente",
    type: "sales-pipeline",
    description: "Cycle de maturité d'un prospect : MQL, SQL, Opportunité et Closing.",
    svg: `<svg viewBox="0 0 300 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="150" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 35)">
        <rect x="0" y="0" width="60" height="60" rx="30" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
        <text x="30" y="34" fill="#1e40af" font-size="9" font-weight="bold" text-anchor="middle">Lead</text>

        <line x1="60" y1="30" x2="80" y2="30" stroke="#94a3b8" stroke-width="2"/>

        <rect x="80" y="0" width="60" height="60" rx="30" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
        <text x="110" y="34" fill="#92400e" font-size="9" font-weight="bold" text-anchor="middle">MQL</text>

        <line x1="140" y1="30" x2="160" y2="30" stroke="#94a3b8" stroke-width="2"/>

        <rect x="160" y="0" width="60" height="60" rx="30" fill="#fce7f3" stroke="#db2777" stroke-width="2"/>
        <text x="190" y="34" fill="#9d174d" font-size="9" font-weight="bold" text-anchor="middle">SQL</text>

        <line x1="220" y1="30" x2="240" y2="30" stroke="#94a3b8" stroke-width="2"/>

        <rect x="240" y="0" width="50" height="60" rx="8" fill="#dcfce7" stroke="#16a3a4" stroke-width="2"/>
        <text x="265" y="34" fill="#15803d" font-size="9" font-weight="bold" text-anchor="middle">CLIENT</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 5 : Finance & Comptabilité (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-23",
    name: "Analyse du Flux de Trésorerie (Cashflow)",
    domain: "Finance & Comptabilité",
    type: "cashflow-analysis",
    description: "Vue schématique des entrées et sorties de trésorerie opérationnelle.",
    svg: `<svg viewBox="0 0 300 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="170" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 20)">
        <rect x="100" y="40" width="90" height="60" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
        <text x="145" y="68" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">TRÉSORERIE</text>
        <text x="145" y="82" fill="#38bdf8" font-size="8" text-anchor="middle">Compte Courant</text>

        <!-- Inflows -->
        <line x1="10" y1="30" x2="100" y2="60" stroke="#22c55e" stroke-width="3"/>
        <text x="35" y="35" fill="#4ade80" font-size="8" font-weight="bold">+ Ventes Clients</text>

        <!-- Outflows -->
        <line x1="190" y1="80" x2="270" y2="120" stroke="#ef4444" stroke-width="3"/>
        <text x="235" y="135" fill="#fca5a5" font-size="8" font-weight="bold">- Salaires & Charges</text>
      </g>
    </svg>`
  },
  {
    id: "diag-24",
    name: "Seuil de Rentabilité (Point Mort)",
    domain: "Finance & Comptabilité",
    type: "break-even",
    description: "Croisement du Chiffre d'Affaires avec les Coûts Fixes et Coûts Variables.",
    svg: `<svg viewBox="0 0 300 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(25, 20)">
        <path d="M 0 0 L 0 120 L 250 120" stroke="#475569" stroke-width="2"/>
        <!-- Fixed costs -->
        <line x1="0" y1="80" x2="240" y2="80" stroke="#94a3b8" stroke-dasharray="3,3"/>
        <text x="200" y="75" fill="#64748b" font-size="7">Coûts Fixes</text>

        <!-- Total costs -->
        <line x1="0" y1="80" x2="240" y2="20" stroke="#ef4444" stroke-width="2"/>
        <!-- Revenues -->
        <line x1="0" y1="120" x2="240" y2="10" stroke="#16a34a" stroke-width="2"/>

        <!-- Intersection -->
        <circle cx="130" cy="48" r="5" fill="#f59e0b"/>
        <text x="130" y="40" fill="#b45309" font-size="8" font-weight="bold" text-anchor="middle">SEUIL DE RENTABILITÉ</text>
      </g>
    </svg>`
  },
  {
    id: "diag-25",
    name: "Pyramide des Investissements (Risque)",
    domain: "Finance & Comptabilité",
    type: "investment-pyramid",
    description: "Allocation d'actifs du capital sécurisé au capital risque spéculatif.",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#0f172a"/>
      <g transform="translate(20, 15)">
        <polygon points="120,0 150,40 90,40" fill="#dc2626"/>
        <text x="120" y="28" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Crypto / M&A</text>

        <polygon points="88,43 152,43 180,90 60,90" fill="#f59e0b"/>
        <text x="120" y="70" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Actions & Immo</text>

        <polygon points="58,93 182,93 210,140 30,140" fill="#16a34a"/>
        <text x="120" y="120" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Livrets & Obligations (Sûr)</text>
      </g>
    </svg>`
  },
  {
    id: "diag-26",
    name: "Bilan Comptable (Actif / Passif)",
    domain: "Finance & Comptabilité",
    type: "accounting-balance",
    description: "Équilibre patrimonial entre Actif Immobilisé/Circulant et Capitaux Propres.",
    svg: `<svg viewBox="0 0 300 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 15)">
        <rect x="0" y="0" width="130" height="130" rx="6" fill="#dbeafe" stroke="#2563eb"/>
        <text x="65" y="20" fill="#1e40af" font-size="10" font-weight="bold" text-anchor="middle">ACTIF</text>
        <line x1="10" y1="28" x2="120" y2="28" stroke="#3b82f6"/>
        <text x="10" y="50" fill="#1e3a8a" font-size="8">• Immobilisations</text>
        <text x="10" y="75" fill="#1e3a8a" font-size="8">• Stocks & Créances</text>
        <text x="10" y="100" fill="#1e3a8a" font-size="8">• Banque & Disponibilités</text>

        <rect x="140" y="0" width="130" height="130" rx="6" fill="#dcfce7" stroke="#16a34a"/>
        <text x="205" y="20" fill="#166534" font-size="10" font-weight="bold" text-anchor="middle">PASSIF</text>
        <line x1="150" y1="28" x2="260" y2="28" stroke="#22c55e"/>
        <text x="150" y="50" fill="#14532d" font-size="8">• Capitaux Propres</text>
        <text x="150" y="75" fill="#14532d" font-size="8">• Dettes Financières</text>
        <text x="150" y="100" fill="#14532d" font-size="8">• Dettes Fournisseurs</text>
      </g>
    </svg>`
  },
  {
    id: "diag-27",
    name: "Cycle d'Investissement & ROI",
    domain: "Finance & Comptabilité",
    type: "roi-cycle",
    description: "Inversion de la courbe de trésorerie avant rentabilisation du capital.",
    svg: `<svg viewBox="0 0 280 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(20, 20)">
        <line x1="0" y1="60" x2="240" y2="60" stroke="#64748b" stroke-dasharray="2,2"/>
        <path d="M 0 60 Q 50 120 120 60 T 240 10" fill="none" stroke="#38bdf8" stroke-width="3"/>
        <circle cx="50" cy="100" r="4" fill="#ef4444"/><text x="50" y="115" fill="#fca5a5" font-size="7" text-anchor="middle">Investissement CAPEX</text>
        <circle cx="210" cy="20" r="4" fill="#22c55e"/><text x="210" y="35" fill="#86efac" font-size="7" text-anchor="middle">ROI Positif</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 6 : Ressources Humaines & Org (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-28",
    name: "Organigramme Hiérarchique & Matriciel",
    domain: "Ressources Humaines",
    type: "hr-org-chart",
    description: "Arborescence d'organisation d'entreprise par pôles et management.",
    svg: `<svg viewBox="0 0 300 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 15)">
        <rect x="100" y="0" width="70" height="30" rx="4" fill="#1e293b"/><text x="135" y="18" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Direction</text>

        <path d="M 135 30 L 135 50 M 45 50 L 225 50 M 45 50 L 45 70 M 135 50 L 135 70 M 225 50 L 225 70" stroke="#94a3b8" stroke-width="2"/>

        <rect x="10" y="70" width="70" height="30" rx="4" fill="#dbeafe" stroke="#2563eb"/><text x="45" y="88" fill="#1e40af" font-size="8" text-anchor="middle">Pôle Tech</text>
        <rect x="100" y="70" width="70" height="30" rx="4" fill="#dcfce7" stroke="#16a34a"/><text x="135" y="88" fill="#166534" font-size="8" text-anchor="middle">Pôle Ventes</text>
        <rect x="190" y="70" width="70" height="30" rx="4" fill="#fef3c7" stroke="#d97706"/><text x="225" y="88" fill="#92400e" font-size="8" text-anchor="middle">Pôle RH</text>
      </g>
    </svg>`
  },
  {
    id: "diag-29",
    name: "Parcours d'Onboarding Collaborateur",
    domain: "Ressources Humaines",
    type: "hr-onboarding",
    description: "Feuille de route d'intégration du premier jour au bilan à 90 jours.",
    svg: `<svg viewBox="0 0 320 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="150" rx="8" fill="#0f172a" />
      <g transform="translate(15, 25)">
        <line x1="20" y1="50" x2="270" y2="50" stroke="#334155" stroke-width="4"/>
        <circle cx="30" cy="50" r="16" fill="#3b82f6"/><text x="30" y="54" fill="#fff" font-size="8" text-anchor="middle">J1</text>
        <text x="30" y="80" fill="#93c5fd" font-size="7" text-anchor="middle">Accueil & Kit</text>

        <circle cx="110" cy="50" r="16" fill="#10b981"/><text x="110" y="54" fill="#fff" font-size="8" text-anchor="middle">J7</text>
        <text x="110" y="80" fill="#a7f3d0" font-size="7" text-anchor="middle">Formations</text>

        <circle cx="190" cy="50" r="16" fill="#f59e0b"/><text x="190" y="54" fill="#fff" font-size="8" text-anchor="middle">J30</text>
        <text x="190" y="80" fill="#fde68a" font-size="7" text-anchor="middle">Autonomie</text>

        <circle cx="270" cy="50" r="16" fill="#ec4899"/><text x="270" y="54" fill="#fff" font-size="8" text-anchor="middle">J90</text>
        <text x="270" y="80" fill="#fbcfe8" font-size="7" text-anchor="middle">Bilan d'Étape</text>
      </g>
    </svg>`
  },
  {
    id: "diag-30",
    name: "Pyramide de Compétences & GPEC",
    domain: "Ressources Humaines",
    type: "hr-skills",
    description: "Gestion prévisionnelle des emplois : Hard Skills, Soft Skills, Leadership.",
    svg: `<svg viewBox="0 0 280 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(20, 15)">
        <polygon points="120,0 145,35 95,35" fill="#8b5cf6"/>
        <text x="120" y="24" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Vision & Stratégie</text>

        <polygon points="93,38 147,38 175,80 65,80" fill="#3b82f6"/>
        <text x="120" y="62" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Soft Skills & Management</text>

        <polygon points="63,83 177,83 205,125 35,125" fill="#10b981"/>
        <text x="120" y="108" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Savoir-faire Technique (Hard)</text>
      </g>
    </svg>`
  },
  {
    id: "diag-31",
    name: "Processus de Recrutement Talent",
    domain: "Ressources Humaines",
    type: "hr-recruitment",
    description: "Pipeline d'embauche : Sourcing, Entretien RH, Test technique, Offre.",
    svg: `<svg viewBox="0 0 300 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="150" rx="8" fill="#0f172a" />
      <g transform="translate(15, 25)">
        <rect x="0" y="20" width="60" height="50" rx="6" fill="#1e293b" stroke="#38bdf8"/><text x="30" y="48" fill="#38bdf8" font-size="8" text-anchor="middle">1. Sourcing</text>
        <line x1="60" y1="45" x2="80" y2="45" stroke="#38bdf8"/>
        <rect x="80" y="20" width="60" height="50" rx="6" fill="#1e293b" stroke="#fbbf24"/><text x="110" y="48" fill="#fbbf24" font-size="8" text-anchor="middle">2. Entretien</text>
        <line x1="140" y1="45" x2="160" y2="45" stroke="#fbbf24"/>
        <rect x="160" y="20" width="60" height="50" rx="6" fill="#1e293b" stroke="#a7f3d0"/><text x="190" y="48" fill="#a7f3d0" font-size="8" text-anchor="middle">3. Test</text>
        <line x1="220" y1="45" x2="240" y2="45" stroke="#a7f3d0"/>
        <rect x="240" y="20" width="50" height="50" rx="6" fill="#16a34a"/><text x="265" y="48" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">OFFRE</text>
      </g>
    </svg>`
  },
  {
    id: "diag-32",
    name: "Évaluation Feedback 360°",
    domain: "Ressources Humaines",
    type: "hr-360-feedback",
    description: "Évaluation de performance multi-source (Manager, Pairs, Équipe, Auto).",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 85)">
        <circle cx="0" cy="0" r="28" fill="#1e293b"/><text x="0" y="4" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">COLLABORATEUR</text>

        <rect x="-35" y="-65" width="70" height="22" rx="4" fill="#dbeafe"/><text x="0" y="-51" fill="#1e40af" font-size="8" text-anchor="middle">Manager (+1)</text>
        <rect x="-35" y="45" width="70" height="22" rx="4" fill="#dcfce7"/><text x="0" y="59" fill="#166534" font-size="8" text-anchor="middle">Équipe (-1)</text>
        <rect x="-110" y="-10" width="60" height="22" rx="4" fill="#fef3c7"/><text x="-80" y="4" fill="#92400e" font-size="8" text-anchor="middle">Pairs</text>
        <rect x="50" y="-10" width="60" height="22" rx="4" fill="#fce7f3"/><text x="80" y="4" fill="#9d174d" font-size="8" text-anchor="middle">Clients</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 7 : Qualité & Sécurité (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-33",
    name: "Diagramme d'Ishikawa (Cause-Effet)",
    domain: "Qualité & Sécurité",
    type: "ishikawa-fishbone",
    description: "Arête de poisson des 5M (Matière, Matériel, Méthode, Main d'œuvre, Milieu).",
    svg: `<svg viewBox="0 0 320 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="180" rx="8" fill="#0f172a" />
      <g transform="translate(15, 20)">
        <line x1="10" y1="70" x2="230" y2="70" stroke="#94a3b8" stroke-width="4"/>
        <polygon points="230,55 270,70 230,85" fill="#ef4444"/>
        <text x="250" y="73" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">PANNES</text>

        <!-- Ribs -->
        <line x1="50" y1="70" x2="90" y2="20" stroke="#38bdf8" stroke-width="2"/><text x="90" y="15" fill="#38bdf8" font-size="8">Matière</text>
        <line x1="120" y1="70" x2="160" y2="20" stroke="#38bdf8" stroke-width="2"/><text x="160" y="15" fill="#38bdf8" font-size="8">Matériel</text>

        <line x1="50" y1="70" x2="90" y2="120" stroke="#4ade80" stroke-width="2"/><text x="90" y="130" fill="#4ade80" font-size="8">Méthode</text>
        <line x1="120" y1="70" x2="160" y2="120" stroke="#4ade80" stroke-width="2"/><text x="160" y="130" fill="#4ade80" font-size="8">Main d'œuvre</text>
      </g>
    </svg>`
  },
  {
    id: "diag-34",
    name: "Roue de Deming PDCA (Qualité)",
    domain: "Qualité & Sécurité",
    type: "deming-pdca",
    description: "Cycle d'amélioration continue : Plan (Planifier), Do (Faire), Check (Contrôler), Act (Agir).",
    svg: `<svg viewBox="0 0 280 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="180" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 90)">
        <circle cx="0" cy="0" r="65" fill="#f8fafc" stroke="#3b82f6" stroke-width="3"/>
        <path d="M 0 -65 L 0 65 M -65 0 L 65 0" stroke="#cbd5e1" stroke-width="2"/>

        <text x="-30" y="-30" fill="#1e40af" font-size="14" font-weight="bold">PLAN</text>
        <text x="15" y="-30" fill="#166534" font-size="14" font-weight="bold">DO</text>
        <text x="-35" y="35" fill="#92400e" font-size="14" font-weight="bold">CHECK</text>
        <text x="15" y="35" fill="#991b1b" font-size="14" font-weight="bold">ACT</text>
      </g>
    </svg>`
  },
  {
    id: "diag-35",
    name: "Diagramme de Pareto (Loi 80/20)",
    domain: "Qualité & Sécurité",
    type: "pareto-chart",
    description: "Priorisation des non-conformités : 20% des causes génèrent 80% des défauts.",
    svg: `<svg viewBox="0 0 300 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="160" rx="8" fill="#0f172a" />
      <g transform="translate(20, 20)">
        <!-- Bars -->
        <rect x="20" y="20" width="35" height="100" fill="#ef4444" rx="2"/>
        <rect x="65" y="50" width="35" height="70" fill="#ef4444" rx="2"/>
        <rect x="110" y="90" width="35" height="30" fill="#f59e0b" rx="2"/>
        <rect x="155" y="105" width="35" height="15" fill="#3b82f6" rx="2"/>

        <!-- Cumulative Curve 80/20 -->
        <path d="M 37 20 L 82 10 L 127 5 L 172 2" fill="none" stroke="#22c55e" stroke-width="3"/>
        <line x1="0" y1="30" x2="250" y2="30" stroke="#fbbf24" stroke-dasharray="3,3"/>
        <text x="210" y="25" fill="#fbbf24" font-size="8">Seuil 80%</text>
      </g>
    </svg>`
  },
  {
    id: "diag-36",
    name: "Arbre d'Analyse des Risques (HACCP)",
    domain: "Qualité & Sécurité",
    type: "risk-assessment-tree",
    description: "Identification des points critiques de contrôle (CCP) et seuils d'alerte.",
    svg: `<svg viewBox="0 0 300 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 15)">
        <rect x="100" y="0" width="80" height="30" rx="4" fill="#dc2626"/><text x="140" y="18" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Danger Identifié</text>
        <line x1="140" y1="30" x2="140" y2="50" stroke="#94a3b8" stroke-width="2"/>
        
        <polygon points="140,50 180,75 140,100 100,75" fill="#fef3c7" stroke="#f59e0b"/>
        <text x="140" y="78" fill="#92400e" font-size="7" text-anchor="middle">Critique ?</text>

        <line x1="180" y1="75" x2="220" y2="75" stroke="#94a3b8"/>
        <rect x="220" y="60" width="60" height="30" rx="4" fill="#dcfce7" stroke="#16a34a"/><text x="250" y="78" fill="#15803d" font-size="8" font-weight="bold" text-anchor="middle">CCP Validé</text>
      </g>
    </svg>`
  },
  {
    id: "diag-37",
    name: "Arbre des Causes d'Accident du Travail",
    domain: "Qualité & Sécurité",
    type: "accident-tree",
    description: "Rétro-analyse des faits pour la prévention de la sécurité au travail.",
    svg: `<svg viewBox="0 0 280 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 20)">
        <rect x="180" y="45" width="70" height="30" rx="4" fill="#ef4444"/><text x="215" y="63" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">ACCIDENT</text>

        <line x1="120" y1="30" x2="180" y2="60" stroke="#f87171"/>
        <rect x="50" y="15" width="70" height="25" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="85" y="30" fill="#38bdf8" font-size="7" text-anchor="middle">Sol Glissant</text>

        <line x1="120" y1="90" x2="180" y2="60" stroke="#f87171"/>
        <rect x="50" y="80" width="70" height="25" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="85" y="95" fill="#38bdf8" font-size="7" text-anchor="middle">Pas de EPI</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 8 : Éducation & Recherche (5 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-38",
    name: "Taxonomie de Bloom (Apprentissage)",
    domain: "Éducation & Recherche",
    type: "bloom-taxonomy",
    description: "6 niveaux cognitifs : Mémoriser, Comprendre, Appliquer, Analyser, Évaluer, Créer.",
    svg: `<svg viewBox="0 0 280 180" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="180" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(20, 10)">
        <polygon points="120,0 140,25 100,25" fill="#7c3aed"/><text x="120" y="18" fill="#fff" font-size="7" text-anchor="middle">Créer</text>
        <polygon points="98,28 142,28 158,52 82,52" fill="#2563eb"/><text x="120" y="44" fill="#fff" font-size="7" text-anchor="middle">Évaluer</text>
        <polygon points="80,55 160,55 178,79 62,79" fill="#0284c7"/><text x="120" y="70" fill="#fff" font-size="7" text-anchor="middle">Analyser</text>
        <polygon points="60,82 180,82 198,106 42,106" fill="#16a34a"/><text x="120" y="97" fill="#fff" font-size="7" text-anchor="middle">Appliquer</text>
        <polygon points="40,109 200,109 218,133 22,133" fill="#d97706"/><text x="120" y="124" fill="#fff" font-size="7" text-anchor="middle">Comprendre</text>
        <polygon points="20,136 220,136 240,160 0,160" fill="#dc2626"/><text x="120" y="151" fill="#fff" font-size="7" text-anchor="middle">Mémoriser</text>
      </g>
    </svg>`
  },
  {
    id: "diag-39",
    name: "Démarche Scientifique & Réfutabilité",
    domain: "Éducation & Recherche",
    type: "scientific-method",
    description: "Observation ➔ Hypothèse ➔ Expérimentation ➔ Analyse ➔ Conclusion.",
    svg: `<svg viewBox="0 0 320 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 25)">
        <rect x="0" y="30" width="55" height="40" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="27" y="53" fill="#38bdf8" font-size="7" text-anchor="middle">Observation</text>
        <line x1="55" y1="50" x2="70" y2="50" stroke="#94a3b8"/>
        <rect x="70" y="30" width="55" height="40" rx="4" fill="#1e293b" stroke="#fbbf24"/><text x="97" y="53" fill="#fbbf24" font-size="7" text-anchor="middle">Hypothèse</text>
        <line x1="125" y1="50" x2="140" y2="50" stroke="#94a3b8"/>
        <rect x="140" y="30" width="65" height="40" rx="4" fill="#1e293b" stroke="#a7f3d0"/><text x="172" y="53" fill="#a7f3d0" font-size="7" text-anchor="middle">Expérience</text>
        <line x1="205" y1="50" x2="220" y2="50" stroke="#94a3b8"/>
        <rect x="220" y="30" width="65" height="40" rx="4" fill="#16a34a"/><text x="252" y="53" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">THÉORIE</text>
      </g>
    </svg>`
  },
  {
    id: "diag-40",
    name: "Carte Mentale (Mind Map) Idéation",
    domain: "Éducation & Recherche",
    type: "mindmap-ideation",
    description: "Arborescence d'idées rayonnantes autour d'un sujet central.",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 85)">
        <circle cx="0" cy="0" r="30" fill="#2563eb"/><text x="0" y="4" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">SUJET</text>

        <path d="M -20 -20 L -70 -50 M 20 -20 L 70 -50 M -20 20 L -70 50 M 20 20 L 70 50" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="-70" cy="-50" r="18" fill="#10b981"/><text x="-70" y="-47" fill="#fff" font-size="7" text-anchor="middle">Idée A</text>
        <circle cx="70" cy="-50" r="18" fill="#f59e0b"/><text x="70" y="-47" fill="#fff" font-size="7" text-anchor="middle">Idée B</text>
        <circle cx="-70" cy="50" r="18" fill="#ec4899"/><text x="-70" y="53" fill="#fff" font-size="7" text-anchor="middle">Idée C</text>
        <circle cx="70" cy="50" r="18" fill="#8b5cf6"/><text x="70" y="53" fill="#fff" font-size="7" text-anchor="middle">Idée D</text>
      </g>
    </svg>`
  },
  {
    id: "diag-41",
    name: "Cycle Hydrologique de l'Eau",
    domain: "Éducation & Recherche",
    type: "water-cycle",
    description: "Évaporation, Condensation, Précipitations et Infiltration.",
    svg: `<svg viewBox="0 0 280 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="160" rx="8" fill="#0f172a"/>
      <g transform="translate(20, 20)">
        <circle cx="40" cy="30" r="15" fill="#f59e0b"/><text x="40" y="34" fill="#fff" font-size="6" text-anchor="middle">Soleil</text>
        <path d="M 120 20 Q 150 10 180 20 Q 210 30 180 40 Q 150 40 120 20" fill="#64748b"/><text x="160" y="30" fill="#fff" font-size="7">Nuage</text>

        <path d="M 40 110 Q 120 90 220 110 L 220 130 L 40 130 Z" fill="#0284c7"/><text x="130" y="122" fill="#fff" font-size="7" text-anchor="middle">Océan / Nappe</text>
      </g>
    </svg>`
  },
  {
    id: "diag-42",
    name: "Diagramme de Venn Triple Intersections",
    domain: "Éducation & Recherche",
    type: "venn-triple",
    description: "3 ensembles croisés (A, B, C) avec leurs intersections multiples.",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 80)">
        <circle cx="-25" cy="-20" r="45" fill="#3b82f6" fill-opacity="0.4" stroke="#2563eb"/>
        <circle cx="25" cy="-20" r="45" fill="#10b981" fill-opacity="0.4" stroke="#16a34a"/>
        <circle cx="0" cy="25" r="45" fill="#f59e0b" fill-opacity="0.4" stroke="#d97706"/>
        <text x="0" y="-3" font-size="8" fill="#0f172a" font-weight="bold" text-anchor="middle">A ∩ B ∩ C</text>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 9 : Santé & Médecine (4 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-43",
    name: "Parcours de Soins du Patient",
    domain: "Santé & Médecine",
    type: "patient-journey",
    description: "De la consultation initiale au traitement et au suivi médical à domicile.",
    svg: `<svg viewBox="0 0 300 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 25)">
        <rect x="0" y="20" width="60" height="45" rx="6" fill="#1e293b" stroke="#ef4444"/><text x="30" y="45" fill="#fca5a5" font-size="7" text-anchor="middle">1. Urgence</text>
        <line x1="60" y1="42" x2="80" y2="42" stroke="#ef4444"/>
        <rect x="80" y="20" width="60" height="45" rx="6" fill="#1e293b" stroke="#38bdf8"/><text x="110" y="45" fill="#38bdf8" font-size="7" text-anchor="middle">2. Diagnostic</text>
        <line x1="140" y1="42" x2="160" y2="42" stroke="#38bdf8"/>
        <rect x="160" y="20" width="60" height="45" rx="6" fill="#1e293b" stroke="#a7f3d0"/><text x="190" y="45" fill="#a7f3d0" font-size="7" text-anchor="middle">3. Soins</text>
        <line x1="220" y1="42" x2="240" y2="42" stroke="#a7f3d0"/>
        <rect x="240" y="20" width="50" height="45" rx="6" fill="#16a34a"/><text x="265" y="45" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">Suivi</text>
      </g>
    </svg>`
  },
  {
    id: "diag-44",
    name: "Arbre Décisionnel Diagnostic Médical",
    domain: "Santé & Médecine",
    type: "medical-decision-tree",
    description: "Protocole clinique : Symptômes ➔ Examens ➔ Traitement ciblé.",
    svg: `<svg viewBox="0 0 280 160" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="160" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(15, 15)">
        <rect x="90" y="0" width="70" height="25" rx="4" fill="#1e293b"/><text x="125" y="16" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">Symptôme</text>
        <line x1="125" y1="25" x2="125" y2="45" stroke="#94a3b8"/>
        <polygon points="125,45 160,65 125,85 90,65" fill="#fee2e2" stroke="#ef4444"/>
        <text x="125" y="68" fill="#991b1b" font-size="7" text-anchor="middle">Fèvre > 38.5° ?</text>
      </g>
    </svg>`
  },
  {
    id: "diag-45",
    name: "Phases d'Essai Clinique Pharma",
    domain: "Santé & Médecine",
    type: "pharma-trial-phases",
    description: "Processus de recherche : Phase I (Innocuité), II (Efficacité), III (Pivotal), IV (AMM).",
    svg: `<svg viewBox="0 0 320 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(10, 25)">
        <rect x="0" y="20" width="60" height="50" rx="4" fill="#312e81"/><text x="30" y="42" fill="#c7d2fe" font-size="8" font-weight="bold" text-anchor="middle">Phase I</text><text x="30" y="55" fill="#a5b4fc" font-size="6" text-anchor="middle">20-100 vols.</text>
        <rect x="70" y="20" width="60" height="50" rx="4" fill="#1e3a8a"/><text x="100" y="42" fill="#bfdbfe" font-size="8" font-weight="bold" text-anchor="middle">Phase II</text><text x="100" y="55" fill="#93c5fd" font-size="6" text-anchor="middle">100-300 pat.</text>
        <rect x="140" y="20" width="65" height="50" rx="4" fill="#065f46"/><text x="172" y="42" fill="#a7f3d0" font-size="8" font-weight="bold" text-anchor="middle">Phase III</text><text x="172" y="55" fill="#6ee7b7" font-size="6" text-anchor="middle">1000+ pat.</text>
        <rect x="215" y="20" width="80" height="50" rx="4" fill="#16a34a"/><text x="255" y="42" fill="#fff" font-size="8" font-weight="bold" text-anchor="middle">AMM / Market</text>
      </g>
    </svg>`
  },
  {
    id: "diag-46",
    name: "Réseau de Transmission Épidémique",
    domain: "Santé & Médecine",
    type: "epidemic-transmission",
    description: "Modèle de propagation virale et taux de reproduction R0.",
    svg: `<svg viewBox="0 0 280 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="150" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 75)">
        <circle cx="0" cy="0" r="16" fill="#dc2626"/><text x="0" y="4" fill="#fff" font-size="7" font-weight="bold" text-anchor="middle">R0</text>
        <line x1="-16" y1="-10" x2="-60" y2="-35" stroke="#f87171"/><circle cx="-60" cy="-35" r="10" fill="#f59e0b"/>
        <line x1="16" y1="-10" x2="60" y2="-35" stroke="#f87171"/><circle cx="60" cy="-35" r="10" fill="#f59e0b"/>
      </g>
    </svg>`
  },

  // ----------------------------------------------------
  // DOMAINE 10 : Énergie & RSE (4 diagrammes)
  // ----------------------------------------------------
  {
    id: "diag-47",
    name: "Bilan Carbone (Scopes 1, 2, 3)",
    domain: "Énergie & RSE",
    type: "carbon-footprint-scope",
    description: "Émissions directes, d'énergie et indirectes de la chaîne de valeur.",
    svg: `<svg viewBox="0 0 320 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="320" height="170" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 20)">
        <rect x="0" y="10" width="85" height="120" rx="6" fill="#1e293b" stroke="#38bdf8"/>
        <text x="42" y="30" fill="#38bdf8" font-size="9" font-weight="bold" text-anchor="middle">SCOPE 1</text>
        <text x="42" y="60" fill="#94a3b8" font-size="7" text-anchor="middle">Émissions Directes</text>

        <rect x="100" y="10" width="85" height="120" rx="6" fill="#1e293b" stroke="#fbbf24"/>
        <text x="142" y="30" fill="#fbbf24" font-size="9" font-weight="bold" text-anchor="middle">SCOPE 2</text>
        <text x="142" y="60" fill="#94a3b8" font-size="7" text-anchor="middle">Énergie Utilité</text>

        <rect x="200" y="10" width="90" height="120" rx="6" fill="#1e293b" stroke="#4ade80"/>
        <text x="245" y="30" fill="#4ade80" font-size="9" font-weight="bold" text-anchor="middle">SCOPE 3</text>
        <text x="245" y="60" fill="#94a3b8" font-size="7" text-anchor="middle">Achats & Transport</text>
      </g>
    </svg>`
  },
  {
    id: "diag-48",
    name: "Cycle de l'Économie Circulaire",
    domain: "Énergie & RSE",
    type: "circular-economy",
    description: "Réduction, Réutilisation, Réparation, Recyclage et Éco-conception.",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(140, 85)">
        <circle cx="0" cy="0" r="55" fill="none" stroke="#16a34a" stroke-width="8" stroke-dasharray="80,15"/>
        <text x="0" y="4" fill="#14532d" font-size="9" font-weight="bold" text-anchor="middle">ÉCO-DESIGN</text>
      </g>
    </svg>`
  },
  {
    id: "diag-49",
    name: "Transition Énergétique & Smart Grid",
    domain: "Énergie & RSE",
    type: "smart-grid-energy",
    description: "Production renouvelable (Solaire/Éolien) distribuée et stockage réseau.",
    svg: `<svg viewBox="0 0 300 150" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="300" height="150" rx="8" fill="#0f172a"/>
      <g transform="translate(15, 20)">
        <circle cx="40" cy="40" r="22" fill="#d97706"/><text x="40" y="43" fill="#fff" font-size="8" text-anchor="middle">☀️ Solaire</text>
        <line x1="62" y1="40" x2="120" y2="40" stroke="#fbbf24" stroke-width="2"/>
        <rect x="120" y="20" width="60" height="40" rx="6" fill="#1e293b" stroke="#38bdf8"/><text x="150" y="43" fill="#38bdf8" font-size="8" font-anchor="middle" text-anchor="middle">Smart Grid</text>
      </g>
    </svg>`
  },
  {
    id: "diag-50",
    name: "Matrice de Matérialité RSE / ESG",
    domain: "Énergie & RSE",
    type: "esg-materiality-matrix",
    description: "Alignement des enjeux environnementaux, sociaux et attentes parties prenantes.",
    svg: `<svg viewBox="0 0 280 170" width="100%" height="100%" style="overflow: visible;">
      <rect x="0" y="0" width="280" height="170" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(25, 20)">
        <rect x="110" y="10" width="110" height="55" rx="6" fill="#dcfce7" stroke="#16a34a"/>
        <text x="165" y="38" fill="#15803d" font-size="8" font-weight="bold" text-anchor="middle">Priorité RSE Clé</text>
      </g>
    </svg>`
  }
];
