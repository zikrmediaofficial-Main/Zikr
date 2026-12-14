// Explicit icon registry.
//
// The shell used to import the whole lucide-react namespace (`import * as Icons`)
// so icons could be looked up by name from the navigation catalog. That pulled
// every icon into a shared client chunk: 760 KB of JavaScript on every page, on a
// phone, before anything interactive. This module keeps the name lookup and ships
// only the icons the catalog and shell actually reference.
import {
  ArrowLeft, ArrowRight, AudioLines, AudioWaveform, BookMarked, BookOpen, BookOpenCheck, BookOpenText, Bot, Brain, CalendarCheck2, CalendarDays, CalendarHeart, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleDot, CircleHelp, ClipboardList, Clock3, Coins, Compass, Download, Feather, FileCheck2, FileSearch, Gamepad2, GraduationCap, Grid3X3, Headphones, HeartHandshake, House, Info, Landmark, Layers3, Library, LibraryBig, LogIn, Mail, Map, MapPinned, Menu, Minus, MoonStar, Music2, Navigation, Newspaper, Plus, RadioTower, ScrollText, Search, SearchCheck, Settings2, Shield, ShieldCheck, Smartphone, Sparkle, Sparkles, Star, Sun, SunMoon, Trophy, UserCircle2, Users, Video, Volume2, Wrench, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const ICON_REGISTRY: Record<string, LucideIcon> = {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  AudioWaveform,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  BookOpenText,
  Bot,
  Brain,
  CalendarCheck2,
  CalendarDays,
  CalendarHeart,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  CircleHelp,
  ClipboardList,
  Clock3,
  Coins,
  Compass,
  Download,
  Feather,
  FileCheck2,
  FileSearch,
  Gamepad2,
  GraduationCap,
  Grid3X3,
  Headphones,
  HeartHandshake,
  House,
  Info,
  Landmark,
  Layers3,
  Library,
  LibraryBig,
  LogIn,
  Mail,
  Map,
  MapPinned,
  Menu,
  Minus,
  MoonStar,
  Music2,
  Navigation,
  Newspaper,
  Plus,
  RadioTower,
  ScrollText,
  Search,
  SearchCheck,
  Settings2,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkle,
  Sparkles,
  Star,
  Sun,
  SunMoon,
  Trophy,
  UserCircle2,
  Users,
  Video,
  Volume2,
  Wrench,
  X,
};

export function resolveIcon(name?: string | null): LucideIcon {
  if (!name) return Circle;
  return ICON_REGISTRY[name] ?? Circle;
}

export { Circle };
