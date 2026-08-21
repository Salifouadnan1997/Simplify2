import React, { useState, useEffect } from 'react';
import { Tag, Plus, Check, Trash2, Crosshair, AlertCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const SmartTemplate = ({
  content,
  onApplyTemplate,
}: {
  content: string;
  onApplyTemplate: (injectedContent: string) => void;
}) => {
  const { t } = useTranslation();
  const [tags, setTags] = useState<{ id: string; name: string; value: string; x?: number; y?: number }[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [isTagging, setIsTagging] = useState(false);

  const handleAddTag = () => {
    if (newTagName.trim()) {
      setTags([...tags, { id: Math.random().toString(36).substring(7), name: newTagName.trim(), value: '' }]);
      setNewTagName('');
    }
  };

  const handleTagValueChange = (id: string, value: string) => {
    setTags(tags.map((tag) => (tag.id === id ? { ...tag, value } : tag)));
  };

  const handleRemoveTag = (id: string) => {
    setTags(tags.filter((tag) => tag.id !== id));
  };

  const handleApply = () => {
    let injected = content;
    tags.forEach((tag) => {
      // In a real app, this would use a more sophisticated injection mechanism
      // mapping tags to specific coordinates or placeholder markers in the text.
      // Here we just simple replace occurrences of [tag_name] if present,
      // or just append/prepend if not using a specific format.
      const regex = new RegExp(`\\[${tag.name}\\]|\\{${tag.name}\\}`, 'gi');
      if (injected.match(regex)) {
        injected = injected.replace(regex, tag.value);
      } else {
        // If no placeholder, just append it for demonstration of injection
        injected += `\n${tag.name}: ${tag.value}`;
      }
    });
    onApplyTemplate(injected);
  };

  const toggleTaggingMode = () => {
    setIsTagging(!isTagging);
    // This could interact with the main editor canvas to allow clicking to place a tag
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 text-white p-4 overflow-y-auto custom-scrollbar">
      <div className="flex items-center space-x-2 mb-6">
        <Tag className="w-5 h-5 text-indigo-400" />
        <h2 className="text-lg font-semibold">{t("tools.smartTemplate", "Smart Template")}</h2>
      </div>

      <div className="mb-6">
        <p className="text-sm text-slate-400 mb-4">
          Define tags for specific areas in your document for auto-fill data injection. Use [TagName] or {'{TagName}'} in your document text.
        </p>

        <div className="flex space-x-2 mb-4">
          <input
            type="text"
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
            placeholder="Tag name (e.g. ClientName)"
            className="flex-1 bg-slate-800 border border-slate-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            onClick={handleAddTag}
            disabled={!newTagName.trim()}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-700 disabled:text-slate-500 text-white px-3 py-2 rounded-md transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={toggleTaggingMode}
          className={`w-full flex items-center justify-center space-x-2 py-2 px-4 rounded-md border transition-colors mb-6 ${
            isTagging 
              ? "bg-indigo-600/20 border-indigo-500 text-indigo-400" 
              : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
          }`}
        >
          <Crosshair className="w-4 h-4" />
          <span>{isTagging ? "Tagging Mode Active" : "Interactive Tagging Mode"}</span>
        </button>
      </div>

      <div className="space-y-3 flex-1">
        <h3 className="text-sm font-medium text-slate-300 mb-2">Defined Tags</h3>
        {tags.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-slate-500 bg-slate-800/50 rounded-lg border border-dashed border-slate-700">
            <Tag className="w-8 h-8 mb-2 opacity-50" />
            <p className="text-sm">No tags defined yet.</p>
          </div>
        ) : (
          tags.map((tag) => (
            <div key={tag.id} className="bg-slate-800 border border-slate-700 rounded-md p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono bg-slate-900 text-indigo-300 px-2 py-1 rounded">
                  [{tag.name}]
                </span>
                <button
                  onClick={() => handleRemoveTag(tag.id)}
                  className="text-slate-500 hover:text-red-400 p-1"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <input
                type="text"
                value={tag.value}
                onChange={(e) => handleTagValueChange(tag.id, e.target.value)}
                placeholder="Injection value..."
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-sm focus:outline-none focus:border-indigo-500 text-slate-200"
              />
            </div>
          ))
        )}
      </div>

      {tags.length > 0 && (
        <div className="pt-4 mt-auto border-t border-slate-800">
          <button
            onClick={handleApply}
            className="w-full flex items-center justify-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white py-2 px-4 rounded-md transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Apply Injection</span>
          </button>
        </div>
      )}
    </div>
  );
};
