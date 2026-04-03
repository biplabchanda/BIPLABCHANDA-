import React, { useState, useEffect } from 'react';
import { 
  Trophy, 
  Calendar, 
  MapPin, 
  Tv, 
  Search, 
  RefreshCw, 
  ChevronRight, 
  Info,
  ExternalLink,
  Loader2,
  Clock,
  TrendingUp,
  Bell,
  BellRing,
  X,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
  Video
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { getCricketUpdates, findVenues, generatePlayerImage, generateTeamLogo } from './services/gemini';
import { cn } from './lib/utils';
import { Type } from "@google/genai";

// --- Types ---
interface Player {
  name: string;
  stats: string;
  photoUrl?: string;
}

interface MatchDetails {
  date: string;
  team1: string;
  team2: string;
  team1Logo?: string;
  team2Logo?: string;
  tournament: string;
  venue: string;
  umpires: string;
  playersToWatch: Player[];
}

interface NewsArticle {
  title: string;
  summary: string[];
  fullContent: string;
  sourceUrl?: string;
}

interface LiveMatch {
  team1: string;
  team2: string;
  score1: string;
  score2: string;
  status: string;
  commentary: {
    ball: string;
    description: string;
  }[];
  venue?: string;
}

interface MatchAlert {
  id: string;
  matchName: string;
  type: 'start' | 'century' | 'wicket';
  active: boolean;
}

interface MatchHighlight {
  matchName: string;
  result: string;
  summary: string;
  keyMoments: string[];
  topPerformers: {
    name: string;
    contribution: string;
  }[];
  videoUrl?: string;
  isVideoLoading?: boolean;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  timestamp: Date;
}

// --- Components ---

const NewsItem = ({ article }: { article: NewsArticle }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="border-b border-slate-100 dark:border-slate-800 last:border-0 pb-6 last:pb-0 mb-6 last:mb-0">
      <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white mb-3">{article.title}</h3>
      
      <ul className="space-y-2 mb-4">
        {article.summary.map((point, idx) => (
          <li key={idx} className="flex gap-2 text-sm text-slate-600 dark:text-slate-400">
            <span className="text-cricket-green font-bold">•</span>
            {point}
          </li>
        ))}
      </ul>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="pt-2 pb-4 text-sm text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-50 dark:border-slate-800 mt-2">
              <ReactMarkdown>{article.fullContent}</ReactMarkdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="text-xs font-bold text-cricket-green uppercase tracking-wider flex items-center gap-1 hover:underline"
      >
        {isExpanded ? 'Show Less' : 'Read Full Story'}
        <ChevronRight className={cn("w-3 h-3 transition-transform", isExpanded && "rotate-90")} />
      </button>
    </div>
  );
};

const Card = ({ children, className, title, icon: Icon }: { children: React.ReactNode, className?: string, title?: string, icon?: any }) => (
  <div className={cn("bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden", className)}>
    {title && (
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/50">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="w-5 h-5 text-cricket-green" />}
          <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
        </div>
      </div>
    )}
    <div className="p-6">
      {children}
    </div>
  </div>
);

const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse bg-slate-200 dark:bg-slate-800 rounded-lg", className)} />
);

export default function App() {
  const [activeTab, setActiveTab] = useState<'live' | 'schedule' | 'venues' | 'news' | 'alerts' | 'highlights'>('live');
  const [loading, setLoading] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [content, setContent] = useState<string>('');
  const [scheduleData, setScheduleData] = useState<MatchDetails[]>([]);
  const [newsData, setNewsData] = useState<NewsArticle[]>([]);
  const [liveData, setLiveData] = useState<LiveMatch[]>([]);
  const [highlightsData, setHighlightsData] = useState<MatchHighlight[]>([]);
  const [alerts, setAlerts] = useState<MatchAlert[]>([]);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [groundingMetadata, setGroundingMetadata] = useState<any[]>([]);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);

  const addNotification = (title: string, message: string, type: 'info' | 'success' | 'warning' = 'info') => {
    const newNotif: Notification = {
      id: Math.random().toString(36).substr(2, 9),
      title,
      message,
      type,
      timestamp: new Date(),
    };
    setNotifications(prev => [newNotif, ...prev]);
    
    // Auto-remove after 5 seconds
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== newNotif.id));
    }, 5000);
  };

  const toggleAlert = (matchName: string, type: MatchAlert['type']) => {
    const alertId = `${matchName}-${type}`;
    setAlerts(prev => {
      const exists = prev.find(a => a.id === alertId);
      if (exists) {
        addNotification("Alert Removed", `Stopped tracking ${type} for ${matchName}`, 'info');
        return prev.filter(a => a.id !== alertId);
      } else {
        addNotification("Alert Set", `Now tracking ${type} for ${matchName}`, 'success');
        return [...prev, { id: alertId, matchName, type, active: true }];
      }
    });
  };

  const checkAlerts = async () => {
    if (alerts.length === 0) return;

    try {
      const alertQueries = alerts.map(a => `${a.type} in ${a.matchName}`).join(", ");
      const query = `Check the current status of these cricket events: ${alertQueries}. For each event, tell me if it has JUST happened in the last 5 minutes. Return a JSON array of objects with 'id' (matching the input query description) and 'triggered' (boolean).`;
      
      const response = await (new (await import("@google/genai")).GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" })).models.generateContent({
        model: "gemini-3-flash-preview",
        contents: query,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                matchName: { type: Type.STRING },
                type: { type: Type.STRING },
                triggered: { type: Type.BOOLEAN },
                message: { type: Type.STRING }
              },
              required: ["matchName", "type", "triggered", "message"]
            }
          }
        }
      });

      const results = JSON.parse(response.text || "[]");
      results.forEach((res: any) => {
        if (res.triggered) {
          addNotification(`Match Alert: ${res.matchName}`, res.message, 'warning');
        }
      });
    } catch (error) {
      console.error("Error checking alerts:", error);
    }
  };

  // Poll for alerts every 2 minutes
  useEffect(() => {
    const interval = setInterval(checkAlerts, 120000);
    return () => clearInterval(interval);
  }, [alerts]);

  useEffect(() => {
    const checkKey = async () => {
      // @ts-ignore
      if (window.aistudio?.hasSelectedApiKey) {
        // @ts-ignore
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(hasKey);
      }
    };
    checkKey();
  }, []);

  const openKeySelector = async () => {
    // @ts-ignore
    if (window.aistudio?.openSelectKey) {
      // @ts-ignore
      await window.aistudio.openSelectKey();
      setHasApiKey(true);
    }
  };

  const generateVideo = async (matchIndex: number) => {
    const match = highlightsData[matchIndex];
    if (!match || match.videoUrl || match.isVideoLoading) return;

    if (!hasApiKey) {
      addNotification("API Key Required", "Please select a paid API key to generate video highlights.", "warning");
      await openKeySelector();
      return;
    }

    setHighlightsData(prev => prev.map((m, i) => i === matchIndex ? { ...m, isVideoLoading: true } : m));
    addNotification("Generating Video", `Starting video generation for ${match.matchName}. This may take a few minutes.`, "info");

    try {
      const selectedApiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || "";
      const ai = new (await import("@google/genai")).GoogleGenAI({ apiKey: selectedApiKey });
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-lite-generate-preview',
        prompt: `A 15-second cinematic highlight reel of a cricket match between ${match.matchName}. Show key moments like ${match.keyMoments.join(", ")}. Realistic, high quality, sports broadcast style.`,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (downloadLink) {
        const response = await fetch(downloadLink, {
          method: 'GET',
          headers: {
            'x-goog-api-key': selectedApiKey,
          },
        });
        const blob = await response.blob();
        const videoUrl = URL.createObjectURL(blob);
        setHighlightsData(prev => prev.map((m, i) => i === matchIndex ? { ...m, videoUrl, isVideoLoading: false } : m));
        addNotification("Video Ready", `Highlights video for ${match.matchName} is ready!`, "success");
      }
    } catch (error) {
      console.error("Error generating video:", error);
      setHighlightsData(prev => prev.map((m, i) => i === matchIndex ? { ...m, isVideoLoading: false } : m));
      addNotification("Generation Failed", "Failed to generate video. Please try again.", "warning");
    }
  };

  const fetchUpdates = async (tab: string) => {
    setLoading(true);
    try {
      let query = "";
      let response;

      if (tab === 'live') {
        query = "Provide the latest live cricket scores for ongoing international and major domestic matches. For each match, provide: 1. Team 1 Name, 2. Team 2 Name, 3. Team 1 Score, 4. Team 2 Score, 5. Match Status (e.g., 'In Progress', 'Stumps', 'Rain Delay', 'Innings Break'), 6. Venue (if available), and 7. Last 5 balls of commentary (ball number and description).";
        
        const jsonResponse = await (new (await import("@google/genai")).GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" })).models.generateContent({
          model: "gemini-3-flash-preview",
          contents: query,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  team1: { type: Type.STRING },
                  team2: { type: Type.STRING },
                  score1: { type: Type.STRING },
                  score2: { type: Type.STRING },
                  status: { type: Type.STRING },
                  venue: { type: Type.STRING },
                  commentary: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        ball: { type: Type.STRING },
                        description: { type: Type.STRING }
                      },
                      required: ["ball", "description"]
                    }
                  }
                },
                required: ["team1", "team2", "score1", "score2", "status", "commentary"]
              }
            }
          }
        });

        const data = JSON.parse(jsonResponse.text || "[]") as LiveMatch[];
        setLiveData(data);
        setGroundingMetadata(jsonResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || []);
        setLoading(false);
        return;
      } else if (tab === 'schedule') {
        query = "List the upcoming major cricket matches for the next 7 days. For each match, provide a detailed breakdown including: 1. Date and Time, 2. Team 1 Name, 3. Team 2 Name, 4. Tournament, 5. Venue details (Stadium and City), 6. Named Umpires (if available), and 7. Key player statistics or 'Players to Watch' with a brief reason why.";
        
        // Request JSON for schedule
        const jsonResponse = await (new (await import("@google/genai")).GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" })).models.generateContent({
          model: "gemini-3-flash-preview",
          contents: query,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  date: { type: Type.STRING },
                  team1: { type: Type.STRING },
                  team2: { type: Type.STRING },
                  tournament: { type: Type.STRING },
                  venue: { type: Type.STRING },
                  umpires: { type: Type.STRING },
                  playersToWatch: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        stats: { type: Type.STRING }
                      },
                      required: ["name", "stats"]
                    }
                  }
                },
                required: ["date", "team1", "team2", "tournament", "venue", "playersToWatch"]
              }
            }
          }
        });

        const data = JSON.parse(jsonResponse.text || "[]") as MatchDetails[];
        
        // Fetch images for players and logos for teams
        const updatedData = await Promise.all(data.map(async (match) => {
          const [team1Logo, team2Logo, playersWithPhotos] = await Promise.all([
            generateTeamLogo(match.team1),
            generateTeamLogo(match.team2),
            Promise.all(match.playersToWatch.map(async (player) => {
              const photoUrl = await generatePlayerImage(player.name);
              return { ...player, photoUrl: photoUrl || undefined };
            }))
          ]);
          return { 
            ...match, 
            team1Logo: team1Logo || undefined, 
            team2Logo: team2Logo || undefined, 
            playersToWatch: playersWithPhotos 
          };
        }));

        setScheduleData(updatedData);
        setGroundingMetadata(jsonResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || []);
        setLoading(false);
        return;
      } else if (tab === 'news') {
        query = "Summarize the top 5 trending cricket news stories from the last 24 hours. For each story, provide: 1. A catchy title, 2. A concise summary as 3-4 bullet points, and 3. A detailed full content description (2-3 paragraphs).";
        
        const jsonResponse = await (new (await import("@google/genai")).GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" })).models.generateContent({
          model: "gemini-3-flash-preview",
          contents: query,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  summary: { 
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  fullContent: { type: Type.STRING }
                },
                required: ["title", "summary", "fullContent"]
              }
            }
          }
        });

        const data = JSON.parse(jsonResponse.text || "[]") as NewsArticle[];
        setNewsData(data);
        setGroundingMetadata(jsonResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || []);
        setLoading(false);
        return;
      } else if (tab === 'highlights') {
        query = "Provide short text-based match highlights for the top 5 recently completed cricket matches. For each match, include: 1. Match Name, 2. Final Result, 3. A concise summary (2-3 sentences), 4. A list of 3-4 key moments (wickets, boundaries, turning points), and 5. Top 2 performers with their specific contributions.";
        
        const jsonResponse = await (new (await import("@google/genai")).GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" })).models.generateContent({
          model: "gemini-3-flash-preview",
          contents: query,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  matchName: { type: Type.STRING },
                  result: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  keyMoments: { 
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  topPerformers: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        contribution: { type: Type.STRING }
                      },
                      required: ["name", "contribution"]
                    }
                  }
                },
                required: ["matchName", "result", "summary", "keyMoments", "topPerformers"]
              }
            }
          }
        });

        const data = JSON.parse(jsonResponse.text || "[]") as MatchHighlight[];
        setHighlightsData(data);
        setGroundingMetadata(jsonResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || []);
        setLoading(false);
        return;
      } else if (tab === 'venues') {
        if (!location) {
          setContent("Please enable location access to find nearby cricket stadiums or sports bars.");
          setLoading(false);
          return;
        }
        query = "Find nearby cricket stadiums or popular sports bars where I can watch live cricket matches.";
        response = await findVenues(location, query);
      }

      if (response) {
        setContent(response.text || "No updates found.");
        setGroundingMetadata(response.candidates?.[0]?.groundingMetadata?.groundingChunks || []);
      }
    } catch (error) {
      setContent("Failed to fetch updates. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUpdates(activeTab);
  }, [activeTab, location]);

  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error) => {
          console.error("Error getting location:", error);
        }
      );
    }
  }, []);

  const tabs = [
    { id: 'live', label: 'Live Scores', icon: Trophy },
    { id: 'schedule', label: 'Schedule', icon: Calendar },
    { id: 'highlights', label: 'Highlights', icon: Video },
    { id: 'news', label: 'News', icon: TrendingUp },
    { id: 'venues', label: 'Venues', icon: MapPin },
    { id: 'alerts', label: 'Alerts', icon: Bell },
  ];

  return (
    <div className={cn("min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-300 pb-20 md:pb-0", darkMode && "dark")}>
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-cricket-green rounded-xl flex items-center justify-center shadow-lg shadow-cricket-green/20">
              <Trophy className="text-white w-6 h-6" />
            </div>
            <h1 className="text-xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              Cricket<span className="text-cricket-green">Live</span> AI
            </h1>
          </div>
          
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-600 dark:text-slate-400"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button 
              onClick={() => fetchUpdates(activeTab)}
              disabled={loading}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors disabled:opacity-50 text-slate-600 dark:text-slate-400"
            >
              <RefreshCw className={cn("w-5 h-5", loading && "animate-spin")} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Sidebar Navigation - Desktop */}
          <nav className="hidden lg:block lg:col-span-3 space-y-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  "w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all duration-200",
                  activeTab === tab.id 
                    ? "bg-cricket-green text-white shadow-md shadow-cricket-green/20" 
                    : "text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-900 hover:shadow-sm"
                )}
              >
                <tab.icon className="w-5 h-5" />
                {tab.label}
              </button>
            ))}
            
            <div className="mt-8 p-6 bg-gradient-to-br from-slate-800 to-slate-900 dark:from-slate-900 dark:to-black rounded-2xl text-white">
              <Tv className="w-8 h-8 text-cricket-gold mb-4" />
              <h4 className="font-display font-bold mb-2">Where to watch?</h4>
              <p className="text-sm text-slate-300 mb-4">Get the latest streaming info and TV channels for every match.</p>
              <button 
                onClick={() => setActiveTab('news')}
                className="text-xs font-bold uppercase tracking-wider text-cricket-gold flex items-center gap-1 hover:gap-2 transition-all"
              >
                Check Coverage <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </nav>

          {/* Main Content Area */}
          <div className="lg:col-span-9 space-y-6">
            
            {/* Active Tab Title */}
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                {tabs.find(t => t.id === activeTab)?.label}
              </h2>
              <div className="flex items-center gap-4">
                {alerts.length > 0 && (
                  <div className="flex items-center gap-1 text-xs font-bold text-cricket-green bg-cricket-green/10 px-2 py-1 rounded-full">
                    <BellRing className="w-3 h-3 animate-pulse" />
                    {alerts.length} Active Alerts
                  </div>
                )}
                {loading && (
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Updating...
                  </div>
                )}
              </div>
            </div>

            {/* Content Card */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab + (loading ? '-loading' : '-ready')}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="min-h-[400px]">
                  {loading ? (
                    <div className="space-y-4">
                      <Skeleton className="h-8 w-3/4" />
                      <Skeleton className="h-32 w-full" />
                      <Skeleton className="h-32 w-full" />
                      <Skeleton className="h-32 w-full" />
                    </div>
                  ) : activeTab === 'live' ? (
                    <div className="space-y-8">
                      {liveData.length === 0 ? (
                        <div className="text-center py-12">
                          <Trophy className="w-12 h-12 text-slate-200 dark:text-slate-800 mx-auto mb-4" />
                          <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">No live matches</h3>
                          <p className="text-slate-500 dark:text-slate-400 text-sm">There are currently no major matches in progress.</p>
                        </div>
                      ) : (
                        liveData.map((match, idx) => (
                          <div key={idx} className="border-b border-slate-100 dark:border-slate-800 last:border-0 pb-8 last:pb-0">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-3">
                                  <span className={cn(
                                    "px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md",
                                    match.status.toLowerCase().includes('progress') ? "bg-red-500 text-white animate-pulse" : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                  )}>
                                    {match.status}
                                  </span>
                                  {match.venue && (
                                    <span className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1">
                                      <MapPin className="w-3 h-3" /> {match.venue}
                                    </span>
                                  )}
                                </div>
                                
                                <div className="grid grid-cols-2 gap-8">
                                  <div className="space-y-1">
                                    <p className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">{match.team1}</p>
                                    <p className="text-2xl font-display font-bold text-slate-900 dark:text-white">{match.score1}</p>
                                  </div>
                                  <div className="space-y-1 text-right">
                                    <p className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">{match.team2}</p>
                                    <p className="text-2xl font-display font-bold text-slate-900 dark:text-white">{match.score2}</p>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {match.commentary && match.commentary.length > 0 && (
                              <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-100 dark:border-slate-800">
                                <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                                  <TrendingUp className="w-3 h-3" /> Recent Action
                                </h4>
                                <div className="space-y-3">
                                  {match.commentary.map((ball, bIdx) => (
                                    <div key={bIdx} className="flex gap-3 text-sm">
                                      <span className="font-mono font-bold text-cricket-green flex-shrink-0 w-10">{ball.ball}</span>
                                      <p className="text-slate-600 dark:text-slate-400">{ball.description}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  ) : activeTab === 'schedule' ? (
                    <div className="space-y-12">
                      {scheduleData.map((match, idx) => (
                        <div key={idx} className="border-b border-slate-100 dark:border-slate-800 last:border-0 pb-8 last:pb-0">
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
                            <div className="flex-1">
                              <span className="inline-block px-3 py-1 bg-cricket-green/10 text-cricket-green text-xs font-bold rounded-full mb-3">
                                {match.tournament}
                              </span>
                              
                              <div className="flex items-center gap-4 mb-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex-shrink-0">
                                    {match.team1Logo ? (
                                      <img src={match.team1Logo} alt={match.team1} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-500 font-bold text-xs">{match.team1.substring(0, 2)}</div>
                                    )}
                                  </div>
                                  <span className="text-lg font-display font-bold text-slate-900 dark:text-white">{match.team1}</span>
                                </div>
                                <span className="text-slate-400 dark:text-slate-600 font-bold italic">vs</span>
                                <div className="flex items-center gap-3">
                                  <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex-shrink-0">
                                    {match.team2Logo ? (
                                      <img src={match.team2Logo} alt={match.team2} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-500 font-bold text-xs">{match.team2.substring(0, 2)}</div>
                                    )}
                                  </div>
                                  <span className="text-lg font-display font-bold text-slate-900 dark:text-white">{match.team2}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-4">
                                <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> {match.date}
                                </p>
                                <div className="h-4 w-px bg-slate-200 dark:bg-slate-800" />
                                <div className="flex items-center gap-2">
                                  <button 
                                    onClick={() => toggleAlert(`${match.team1} vs ${match.team2}`, 'start')}
                                    className={cn(
                                      "text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md transition-all",
                                      alerts.some(a => a.id === `${match.team1} vs ${match.team2}-start`)
                                        ? "bg-cricket-green text-white"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                                    )}
                                  >
                                    Match Start Alert
                                  </button>
                                  <button 
                                    onClick={() => toggleAlert(`${match.team1} vs ${match.team2}`, 'wicket')}
                                    className={cn(
                                      "text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md transition-all",
                                      alerts.some(a => a.id === `${match.team1} vs ${match.team2}-wicket`)
                                        ? "bg-cricket-green text-white"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                                    )}
                                  >
                                    Wicket Alert
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div className="md:text-right">
                              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center md:justify-end gap-1">
                                <MapPin className="w-3 h-3" /> {match.venue}
                              </p>
                              {match.umpires && (
                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Umpires: {match.umpires}</p>
                              )}
                            </div>
                          </div>

                          <div className="space-y-4">
                            <h4 className="text-sm font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Players to Watch</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {match.playersToWatch.map((player, pIdx) => (
                                <div key={pIdx} className="flex gap-4 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800">
                                  <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 bg-slate-200 dark:bg-slate-700">
                                    {player.photoUrl ? (
                                      <img 
                                        src={player.photoUrl} 
                                        alt={player.name} 
                                        className="w-full h-full object-cover"
                                        referrerPolicy="no-referrer"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-slate-500">
                                        <Trophy className="w-6 h-6 opacity-20" />
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <p className="font-bold text-slate-900 dark:text-white">{player.name}</p>
                                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-tight mt-1">{player.stats}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : activeTab === 'highlights' ? (
                    <div className="space-y-8">
                      {highlightsData.length === 0 ? (
                        <div className="text-center py-12">
                          <Video className="w-12 h-12 text-slate-200 dark:text-slate-800 mx-auto mb-4" />
                          <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">No highlights available</h3>
                          <p className="text-slate-500 dark:text-slate-400 text-sm">Check back later for summaries of completed matches.</p>
                        </div>
                      ) : (
                        highlightsData.map((match, idx) => (
                          <div key={idx} className="border-b border-slate-100 dark:border-slate-800 last:border-0 pb-8 last:pb-0">
                            <div className="mb-4">
                              <h3 className="text-xl font-display font-bold text-slate-900 dark:text-white mb-1">{match.matchName}</h3>
                              <p className="text-sm font-bold text-cricket-green uppercase tracking-wider">{match.result}</p>
                            </div>
                            
                            <p className="text-slate-600 dark:text-slate-400 mb-6 leading-relaxed italic">"{match.summary}"</p>

                            <div className="mb-8">
                              <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 flex items-center justify-center group">
                                {match.videoUrl ? (
                                  <video 
                                    src={match.videoUrl} 
                                    controls 
                                    className="w-full h-full object-cover"
                                  />
                                ) : match.isVideoLoading ? (
                                  <div className="flex flex-col items-center gap-4 text-center p-8">
                                    <Loader2 className="w-10 h-10 text-cricket-green animate-spin" />
                                    <div>
                                      <p className="font-bold text-slate-900 dark:text-white">Generating Video Highlights...</p>
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">This usually takes 1-2 minutes. Please stay on this page.</p>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center gap-4 text-center p-8">
                                    <div className="w-16 h-16 bg-cricket-green/10 text-cricket-green rounded-full flex items-center justify-center group-hover:scale-110 transition-transform">
                                      <Video className="w-8 h-8" />
                                    </div>
                                    <div>
                                      <h4 className="font-bold text-slate-900 dark:text-white">AI Video Highlights</h4>
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Generate a 15-second cinematic summary of this match.</p>
                                    </div>
                                    <button 
                                      onClick={() => generateVideo(idx)}
                                      className="px-6 py-2 bg-cricket-green text-white rounded-full font-bold text-sm shadow-lg shadow-cricket-green/20 hover:bg-cricket-green-dark transition-all"
                                    >
                                      Generate & Play
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              <div className="space-y-3">
                                <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                  <TrendingUp className="w-3 h-3" /> Key Moments
                                </h4>
                                <ul className="space-y-2">
                                  {match.keyMoments.map((moment, mIdx) => (
                                    <li key={mIdx} className="flex gap-2 text-sm text-slate-600 dark:text-slate-400">
                                      <span className="text-cricket-green font-bold">•</span>
                                      {moment}
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              <div className="space-y-3">
                                <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                  <Trophy className="w-3 h-3" /> Top Performers
                                </h4>
                                <div className="space-y-2">
                                  {match.topPerformers.map((performer, pIdx) => (
                                    <div key={pIdx} className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800">
                                      <p className="font-bold text-slate-900 dark:text-white text-sm">{performer.name}</p>
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{performer.contribution}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : activeTab === 'news' ? (
                    <div className="space-y-2">
                      {newsData.map((article, idx) => (
                        <NewsItem key={idx} article={article} />
                      ))}
                    </div>
                  ) : activeTab === 'alerts' ? (
                    <div className="space-y-6">
                      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 p-4 rounded-xl flex gap-3">
                        <Info className="w-5 h-5 text-blue-500 dark:text-blue-400 flex-shrink-0" />
                        <p className="text-sm text-blue-700 dark:text-blue-300">
                          AI-powered alerts track matches in the background. You'll receive notifications here when your selected events occur.
                        </p>
                      </div>

                      {alerts.length === 0 ? (
                        <div className="text-center py-12">
                          <Bell className="w-12 h-12 text-slate-200 dark:text-slate-800 mx-auto mb-4" />
                          <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">No active alerts</h3>
                          <p className="text-slate-500 dark:text-slate-400 text-sm">Go to the Schedule tab to set alerts for upcoming matches.</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <h4 className="text-sm font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Active Tracking</h4>
                          {alerts.map((alert) => (
                            <div key={alert.id} className="flex items-center justify-between p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-cricket-green/10 text-cricket-green rounded-full flex items-center justify-center">
                                  <BellRing className="w-5 h-5" />
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900 dark:text-white">{alert.matchName}</p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">Alert Type: {alert.type}</p>
                                </div>
                              </div>
                              <button 
                                onClick={() => toggleAlert(alert.matchName, alert.type)}
                                className="p-2 hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-400 hover:text-red-500 rounded-full transition-colors"
                              >
                                <X className="w-5 h-5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="markdown-body">
                      <ReactMarkdown>{content}</ReactMarkdown>
                      
                      {groundingMetadata.length > 0 && (
                        <div className="mt-8 pt-6 border-t border-slate-100">
                          <h4 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Info className="w-4 h-4" /> Sources & Links
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {groundingMetadata.map((chunk, idx) => {
                              const source = chunk.web || chunk.maps;
                              if (!source) return null;
                              return (
                                <a 
                                  key={idx}
                                  href={source.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 transition-colors group"
                                >
                                  <span className="text-sm font-medium text-slate-700 truncate pr-4">
                                    {source.title || (chunk.maps ? 'View on Maps' : 'Read Article')}
                                  </span>
                                  <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-cricket-green transition-colors flex-shrink-0" />
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </motion.div>
            </AnimatePresence>

            {/* Quick Stats / Info Grid */}
            {activeTab === 'live' && !loading && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-4">
                  <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Last Updated</p>
                    <p className="text-sm font-bold">Just now</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-4">
                  <div className="w-10 h-10 bg-orange-50 text-orange-600 rounded-lg flex items-center justify-center">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Trending</p>
                    <p className="text-sm font-bold">IPL 2024</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center gap-4">
                  <div className="w-10 h-10 bg-green-50 text-green-600 rounded-lg flex items-center justify-center">
                    <Tv className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">Live Stream</p>
                    <p className="text-sm font-bold">Available</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex justify-around items-center z-50">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "flex flex-col items-center gap-1 p-2 transition-colors",
              activeTab === tab.id ? "text-cricket-green" : "text-slate-400 dark:text-slate-500"
            )}
          >
            <tab.icon className="w-6 h-6" />
            <span className="text-[10px] font-bold uppercase tracking-tighter">{tab.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>

      {/* Toast Notifications */}
      <div className="fixed top-20 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm pointer-events-none">
        <AnimatePresence>
          {notifications.map((notif) => (
            <motion.div
              key={notif.id}
              initial={{ opacity: 0, x: 50, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 20, scale: 0.95 }}
              className="pointer-events-auto"
            >
              <div className={cn(
                "p-4 rounded-2xl shadow-xl border flex gap-3 items-start",
                notif.type === 'success' ? "bg-white dark:bg-slate-900 border-green-100 dark:border-green-900/30" : 
                notif.type === 'warning' ? "bg-white dark:bg-slate-900 border-orange-100 dark:border-orange-900/30" : 
                "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
              )}>
                {notif.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" /> :
                 notif.type === 'warning' ? <AlertCircle className="w-5 h-5 text-orange-500 flex-shrink-0" /> :
                 <Info className="w-5 h-5 text-blue-500 flex-shrink-0" />}
                
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{notif.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{notif.message}</p>
                </div>
                
                <button 
                  onClick={() => setNotifications(prev => prev.filter(n => n.id !== notif.id))}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
