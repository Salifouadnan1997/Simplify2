import React, { useState, useEffect } from "react";
import { Plus, GripVertical, Search, Trash2, CheckCircle2, Blocks } from "lucide-react";

export interface Block {
  id: string;
  name: string;
  category: "En-tête" | "Pied de page" | "Tableau" | "Texte" | "Autre";
  content: string;
}

const DEFAULT_BLOCKS: Block[] = [
  {
    id: "block-header-1",
    name: "En-tête Pro",
    category: "En-tête",
    content: `<div style="text-align: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 20px;">
  <h1 style="color: #0f172a; margin: 0; font-size: 24px; font-weight: bold;">[Nom de l'entreprise]</h1>
  <p style="color: #64748b; margin: 5px 0 0 0;">123 Rue de la Paix, 75000 Paris</p>
</div>`
  },
  {
    id: "block-footer-1",
    name: "Pied de page",
    category: "Pied de page",
    content: `<div style="text-align: center; border-top: 1px solid #e2e8f0; padding-top: 20px; margin-top: 20px; font-size: 12px; color: #94a3b8;">
  <p style="margin: 0;">Confidentialité & Conditions générales applicables. © 2026</p>
</div>`
  },
  {
    id: "block-table-1",
    name: "Tableau de Prix",
    category: "Tableau",
    content: `<table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
  <thead>
    <tr style="background-color: #f8fafc;">
      <th style="border: 1px solid #e2e8f0; padding: 10px; text-align: left;">Article</th>
      <th style="border: 1px solid #e2e8f0; padding: 10px; text-align: right;">Prix</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="border: 1px solid #e2e8f0; padding: 10px;">Service A</td>
      <td style="border: 1px solid #e2e8f0; padding: 10px; text-align: right;">100 €</td>
    </tr>
  </tbody>
</table>`
  }
];

export default function BlocksPanel() {
  const [blocks, setBlocks] = useState<Block[]>(DEFAULT_BLOCKS);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("custom_blocks");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setBlocks([...DEFAULT_BLOCKS, ...parsed]);
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const filteredBlocks = blocks.filter(b => b.name.toLowerCase().includes(search.toLowerCase()) || b.category.toLowerCase().includes(search.toLowerCase()));

  const handleDragStart = (e: React.DragEvent, content: string) => {
    e.dataTransfer.setData("text/html", content);
    e.dataTransfer.setData("text/plain", content.replace(/<[^>]+>/g, ''));
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 relative">
      <div className="p-4 border-b border-slate-200 bg-white shadow-sm z-10">
        <h2 className="text-lg font-semibold flex items-center mb-1">
          <Blocks className="mr-2 text-indigo-600" size={20} />
          Blocs réutilisables
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Glissez-déposez ces blocs directement dans votre document.
        </p>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Rechercher un bloc..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {filteredBlocks.map(block => (
          <div
            key={block.id}
            draggable
            onDragStart={(e) => handleDragStart(e, block.content)}
            className="bg-white border border-slate-200 rounded-lg p-3 hover:shadow-md hover:border-indigo-300 transition-all cursor-grab active:cursor-grabbing flex items-center group"
          >
            <div className="mr-3 text-slate-400 group-hover:text-indigo-500 transition-colors">
              <GripVertical size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-sm text-slate-800 truncate">{block.name}</div>
              <div className="text-xs text-slate-500">{block.category}</div>
            </div>
          </div>
        ))}
        {filteredBlocks.length === 0 && (
          <div className="text-center py-8 text-slate-400">
            Aucun bloc trouvé.
          </div>
        )}
      </div>
    </div>
  );
}
