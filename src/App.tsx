import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { 
  UploadCloud, 
  Search, 
  FileText, 
  Download, 
  Trash2, 
  Wand2, 
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronRight,
  BookOpen
} from 'lucide-react';

interface UploadedFile {
  id: string;
  name: string;
  content: string;
  type: string;
}

interface ExtractedStory {
  id: string;
  title: string;
  content: string;
  sourceFileId: string;
}

export default function App() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [extractedStories, setExtractedStories] = useState<ExtractedStory[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter files based on search query
  const filteredFiles = files.filter(file => 
    file.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    file.content.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFiles = e.target.files;
    if (!uploadedFiles) return;

    const newFiles: UploadedFile[] = [];
    for (let i = 0; i < uploadedFiles.length; i++) {
      const file = uploadedFiles[i];
      try {
        const text = await file.text();
        newFiles.push({
          id: crypto.randomUUID(),
          name: file.name,
          content: text,
          type: file.type || 'text/plain'
        });
      } catch (err) {
        console.error("Failed to read file:", file.name, err);
      }
    }
    setFiles(prev => [...prev, ...newFiles]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeFile = (id: string) => {
    setFiles(prev => prev.filter(f => f.id !== id));
    if (selectedFileId === id) setSelectedFileId(null);
  };

  const removeStory = (id: string) => {
    setExtractedStories(prev => prev.filter(s => s.id !== id));
  };

  const [editingStoryId, setEditingStoryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const startEditing = (story: ExtractedStory) => {
    setEditingStoryId(story.id);
    setEditTitle(story.title);
    setEditContent(story.content);
  };

  const saveEdit = () => {
    if (!editingStoryId) return;
    setExtractedStories(prev => prev.map(s => 
      s.id === editingStoryId 
        ? { ...s, title: editTitle, content: editContent } 
        : s
    ));
    setEditingStoryId(null);
  };

  const cancelEdit = () => {
    setEditingStoryId(null);
  };

  const extractStoriesFromFile = async (fileId: string) => {
    const file = files.find(f => f.id === fileId);
    if (!file) return;

    setIsExtracting(true);
    setError(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const prompt = `
        You are an expert editor. I am providing you with a raw chat log or text export that contains one or more storybooks or creative writing pieces.
        Your task is to extract ONLY the stories themselves, removing all conversational filler (e.g., "Sure, here is the story", "Let me know if you want changes", etc.).
        If there are multiple distinct stories in this text, separate them.
        
        Format your response strictly as a JSON array of objects, where each object has a "title" and "content".
        Example:
        [
          {
            "title": "The Dragon's Lair",
            "content": "Once upon a time..."
          }
        ]
        
        Here is the text to process:
        ---
        ${file.content.substring(0, 30000)} // Limiting to ~30k chars to avoid token limits, adjust if needed
        ---
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        }
      });

      const jsonStr = response.text?.trim();
      if (!jsonStr) throw new Error("No response from AI");

      const parsedStories = JSON.parse(jsonStr);
      
      if (Array.isArray(parsedStories)) {
        const newStories: ExtractedStory[] = parsedStories.map(s => ({
          id: crypto.randomUUID(),
          title: s.title || 'Untitled Story',
          content: s.content || '',
          sourceFileId: file.id
        }));
        setExtractedStories(prev => [...prev, ...newStories]);
      } else {
         throw new Error("Invalid format returned by AI");
      }

    } catch (err: any) {
      console.error("Extraction error:", err);
      setError(err.message || "Failed to extract stories. The file might be too large or the AI encountered an error.");
    } finally {
      setIsExtracting(false);
    }
  };

  const downloadZip = async () => {
    if (extractedStories.length === 0) return;
    
    const zip = new JSZip();
    
    extractedStories.forEach((story, index) => {
      // Sanitize filename
      const safeTitle = story.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      const filename = `${index + 1}-${safeTitle}.txt`;
      zip.file(filename, story.title + '\n\n' + story.content);
    });

    const content = await zip.generateAsync({ type: 'blob' });
    saveAs(content, 'extracted_storybooks.zip');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-2 rounded-lg">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Storybook Extractor</h1>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={downloadZip}
              disabled={extractedStories.length === 0}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-4 py-2 rounded-md font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              Export {extractedStories.length} Stories (ZIP)
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Info Banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-8 flex gap-3 text-blue-800">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold mb-1">How to use this tool:</p>
            <p>Because I cannot directly access your personal Google/Gemini account history, you need to export your chats first (e.g., via Google Takeout, or by copying and saving them as .txt files). Upload those files here, search through them, and use the AI extractor to automatically pull out the clean storybooks ready for Gumroad or X.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Files & Search */}
          <div className="lg:col-span-4 space-y-6">
            
            {/* Upload Area */}
            <div 
              className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center hover:bg-slate-100 transition-colors cursor-pointer bg-white"
              onClick={() => fileInputRef.current?.click()}
            >
              <input 
                type="file" 
                multiple 
                accept=".txt,.md,.json,.html"
                className="hidden" 
                ref={fileInputRef}
                onChange={handleFileUpload}
              />
              <UploadCloud className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">Click to upload chat exports</p>
              <p className="text-xs text-slate-500 mt-1">Supports .txt, .md, .json, .html</p>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input 
                type="text" 
                placeholder="Hunt for keywords (e.g., 'dragon', 'chapter 1')..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
              />
            </div>

            {/* File List */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                <h2 className="font-semibold text-slate-700 text-sm">Uploaded Files ({filteredFiles.length})</h2>
                {files.length > 0 && (
                  <button 
                    onClick={() => { setFiles([]); setSelectedFileId(null); }}
                    className="text-xs text-red-600 hover:text-red-700 font-medium"
                  >
                    Clear All
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {filteredFiles.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-sm">
                    No files found. Upload some to start hunting.
                  </div>
                ) : (
                  filteredFiles.map(file => (
                    <div 
                      key={file.id} 
                      className={`p-3 flex items-center justify-between group cursor-pointer transition-colors ${selectedFileId === file.id ? 'bg-indigo-50 border-l-4 border-indigo-500' : 'hover:bg-slate-50 border-l-4 border-transparent'}`}
                      onClick={() => setSelectedFileId(file.id)}
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <FileText className={`w-4 h-4 shrink-0 ${selectedFileId === file.id ? 'text-indigo-500' : 'text-slate-400'}`} />
                        <span className="text-sm truncate font-medium text-slate-700">{file.name}</span>
                      </div>
                      <button 
                        onClick={(e) => { e.stopPropagation(); removeFile(file.id); }}
                        className="text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                        title="Remove file"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Middle Column: File Preview & Extraction */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 h-[600px] flex flex-col overflow-hidden">
              {selectedFileId ? (
                <>
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
                    <h2 className="font-semibold text-slate-700 text-sm truncate pr-4">
                      {files.find(f => f.id === selectedFileId)?.name}
                    </h2>
                    <button
                      onClick={() => extractStoriesFromFile(selectedFileId)}
                      disabled={isExtracting}
                      className="flex items-center gap-1.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 px-3 py-1.5 rounded text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      {isExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                      {isExtracting ? 'Extracting...' : 'Extract Stories'}
                    </button>
                  </div>
                  
                  {error && (
                    <div className="p-3 bg-red-50 text-red-700 text-sm border-b border-red-100 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p>{error}</p>
                    </div>
                  )}

                  <div className="p-4 overflow-y-auto flex-1 text-sm text-slate-600 font-mono whitespace-pre-wrap bg-slate-50/50">
                    {/* Highlight search terms if any */}
                    {(() => {
                      const content = files.find(f => f.id === selectedFileId)?.content || '';
                      if (!searchQuery) return content;
                      
                      const parts = content.split(new RegExp(`(${searchQuery})`, 'gi'));
                      return parts.map((part, i) => 
                        part.toLowerCase() === searchQuery.toLowerCase() 
                          ? <mark key={i} className="bg-yellow-200 text-yellow-900 rounded-sm px-0.5">{part}</mark> 
                          : part
                      );
                    })()}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                  <FileText className="w-12 h-12 mb-4 opacity-20" />
                  <p>Select a file from the list to preview its contents and extract stories.</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Extracted Stories */}
          <div className="lg:col-span-3 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col h-[600px]">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
                <h2 className="font-semibold text-slate-700 text-sm">Ready for Export ({extractedStories.length})</h2>
                {extractedStories.length > 0 && (
                  <button 
                    onClick={() => setExtractedStories([])}
                    className="text-xs text-red-600 hover:text-red-700 font-medium"
                  >
                    Clear All
                  </button>
                )}
              </div>
              
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/30">
                {extractedStories.length === 0 ? (
                  <div className="text-center text-slate-400 text-sm mt-10">
                    <CheckCircle2 className="w-8 h-8 mx-auto mb-2 opacity-20" />
                    <p>No stories extracted yet.</p>
                    <p className="text-xs mt-1">Use the "Extract Stories" button on a file.</p>
                  </div>
                ) : (
                  extractedStories.map((story, idx) => (
                    <div key={story.id} className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm relative group">
                      {editingStoryId === story.id ? (
                        <div className="space-y-3">
                          <input 
                            type="text" 
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full px-2 py-1 text-sm font-medium border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
                            placeholder="Story Title"
                          />
                          <textarea 
                            value={editContent}
                            onChange={(e) => setEditContent(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none h-32 resize-none font-mono"
                            placeholder="Story Content"
                          />
                          <div className="flex justify-end gap-2">
                            <button onClick={cancelEdit} className="text-xs px-2 py-1 text-slate-500 hover:text-slate-700">Cancel</button>
                            <button onClick={saveEdit} className="text-xs px-2 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700">Save</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => startEditing(story)}
                              className="text-slate-400 hover:text-indigo-500 bg-white rounded-full p-1"
                              title="Edit story"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button 
                              onClick={() => removeStory(story.id)}
                              className="text-slate-400 hover:text-red-500 bg-white rounded-full p-1"
                              title="Remove story"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <h3 className="font-medium text-slate-800 text-sm pr-12 mb-1">{story.title}</h3>
                          <p className="text-xs text-slate-500 line-clamp-3 whitespace-pre-wrap">
                            {story.content}
                          </p>
                          <div className="mt-2 pt-2 border-t border-slate-100 flex justify-between items-center text-[10px] text-slate-400 uppercase font-semibold tracking-wider">
                            <span>Story #{idx + 1}</span>
                            <span>{story.content.length.toLocaleString()} chars</span>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
