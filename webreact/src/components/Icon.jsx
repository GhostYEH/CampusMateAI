import {
  ArrowClockwise, ArrowCounterClockwise, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight,
  ArrowsClockwise, ArrowsOut, Article, Bell, BookOpen, BookOpenText, Bookmark, BookmarkSimple, Brain,
  Buildings, Calendar, CalendarBlank, CalendarCheck, CalendarHeart, CalendarPlus, CaretDown,
  CaretRight, CaretUp, ChalkboardTeacher, ChartLineUp, ChatCircle, ChatCircleText, ChatsCircle,
  Check, CheckCircle, CheckSquare, Checks, Circle, ClipboardText, Clock, ClockCounterClockwise,
  Coffee, Copy, DotsSixVertical, DotsThree, DownloadSimple, Envelope, EnvelopeOpen, EnvelopeSimple,
  Exam, Eye, EyeSlash, File, FileArrowDown, FileText, Files, Fire, Flag, FlagCheckered, Flask,
  FolderOpen, FolderSimple, FolderSimplePlus, ForkKnife, Gear, GraduationCap, HandCoins, Heart,
  HeartStraight, Hourglass, House, IdentificationCard, Info, Layout, Lightbulb, Link as LinkIcon,
  List, ListChecks, ListPlus, Lock, MagnifyingGlass, MapPin, MapTrifold, Megaphone, MoonStars,
  NotePencil, Notebook, PaintBrush, PaperPlaneRight, PaperPlaneTilt, Paperclip, Pause, Pencil,
  Planet, Play, PlayCircle, Plus, PlusCircle, QrCode, Question, Robot, SealCheck, ShieldCheck,
  SignOut, SkipForward, Sparkle, SpeakerHigh, SpeakerSimpleHigh, SpeakerSimpleLow, SpeakerSimpleX,
  SpeakerSlash, SquaresFour, Stack, Star, Stop, Storefront, Student, Sun, SunDim, SunHorizon, Target,
  Timer, Trash, TreasureChest, Tree, Upload, User, UserCircle, Users, UsersThree, WarningCircle,
  Waveform, X,
} from "@phosphor-icons/react";

const icons = {
  ArrowClockwise, ArrowCounterClockwise, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight,
  ArrowsClockwise, ArrowsOut, Article, Bell, BookOpen, BookOpenText, Bookmark, BookmarkSimple, Brain,
  Buildings, Calendar, CalendarBlank, CalendarCheck, CalendarHeart, CalendarPlus, CaretDown,
  CaretRight, CaretUp, ChalkboardTeacher, ChartLineUp, ChatCircle, ChatCircleText, ChatsCircle,
  Check, CheckCircle, CheckSquare, Checks, Circle, ClipboardText, Clock, ClockCounterClockwise,
  Coffee, Copy, DotsSixVertical, DotsThree, DownloadSimple, Envelope, EnvelopeOpen, EnvelopeSimple,
  Exam, Eye, EyeSlash, File, FileArrowDown, FileText, Files, Fire, Flag, FlagCheckered, Flask,
  FolderOpen, FolderSimple, FolderSimplePlus, ForkKnife, Gear, GraduationCap, HandCoins, Heart,
  HeartStraight, Hourglass, House, IdentificationCard, Info, Layout, Lightbulb, Link: LinkIcon, List,
  ListChecks, ListPlus, Lock, MagnifyingGlass, MapPin, MapTrifold, Megaphone, MoonStars, NotePencil,
  Notebook, PaintBrush, PaperPlaneRight, PaperPlaneTilt, Paperclip, Pause, Pencil, Planet, Play,
  PlayCircle, Plus, PlusCircle, QrCode, Question, Robot, SealCheck, ShieldCheck, SignOut,
  SkipForward, Sparkle, SpeakerHigh, SpeakerSimpleHigh, SpeakerSimpleLow, SpeakerSimpleX,
  SpeakerSlash, SquaresFour, Stack, Star, Stop, Storefront, Student, Sun, SunDim, SunHorizon, Target,
  Timer, Trash, TreasureChest, Tree, Upload, User, UserCircle, Users, UsersThree, WarningCircle,
  Waveform, X,
};

export function Icon({ name = "PhSparkle", size = 20, weight = "regular", ...props }) {
  const canonicalName = name.startsWith("Ph") ? name.slice(2) : name;
  const Component = icons[name] || icons[canonicalName] || Sparkle;
  return <Component size={size} weight={weight} aria-hidden="true" {...props} />;
}
