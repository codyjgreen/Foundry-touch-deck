// Key icons: a curated Lucide set stored on a key as "lucide:<name>". Emoji and image paths still work
// (user content), and the emoji our own older defaults used are drawn as their Lucide match.
import {
  Swords, Sword, Shield, ShieldHalf, Skull, Crown, Heart, HeartPulse, Flame, Zap, Sparkles, WandSparkles, Dices, Target,
  Crosshair, Eye, EyeOff, Footprints, Map, MapPin, Compass, Mountain, Trees, Castle, Tent, Home, DoorOpen, DoorClosed,
  Lock, Unlock, KeyRound, Lightbulb, LightbulbOff, Sun, Moon, SunMoon, CloudRain, CloudLightning, Snowflake, Wind, Waves,
  Droplet, Music, Volume2, VolumeX, Square, Play, Pause, SkipBack, SkipForward, Flag, Hourglass, Timer, Bell, Megaphone,
  MessageSquare, ScrollText, BookOpen, Coins, Gem, Package, Backpack, Beer, Utensils, Bed, Ghost, Bug, Bird, Cat, Dog,
  Fish, Biohazard, Bomb, Axe, Hammer, Anchor, Ship, Gift, Star, Trophy, Users, User, UserPlus, Hand, Brain, Activity,
  Plus, Minus, RotateCcw, Shuffle, Image, Film, Feather, Leaf, Bone, Gavel, Scale, Search, Terminal,
} from "lucide-preact";

export const ICONS = {
  swords: Swords, sword: Sword, shield: Shield, "shield-half": ShieldHalf, skull: Skull, crown: Crown, heart: Heart,
  "heart-pulse": HeartPulse, flame: Flame, zap: Zap, sparkles: Sparkles, wand: WandSparkles, dices: Dices, target: Target,
  crosshair: Crosshair, eye: Eye, "eye-off": EyeOff, footprints: Footprints, map: Map, "map-pin": MapPin, compass: Compass,
  mountain: Mountain, trees: Trees, castle: Castle, tent: Tent, home: Home, "door-open": DoorOpen, "door-closed": DoorClosed,
  lock: Lock, unlock: Unlock, key: KeyRound, lightbulb: Lightbulb, "lightbulb-off": LightbulbOff, sun: Sun, moon: Moon,
  dusk: SunMoon, rain: CloudRain, storm: CloudLightning, snow: Snowflake, wind: Wind, waves: Waves, droplet: Droplet,
  music: Music, volume: Volume2, mute: VolumeX, stop: Square, play: Play, pause: Pause, "skip-back": SkipBack,
  "skip-forward": SkipForward, flag: Flag, hourglass: Hourglass, timer: Timer, bell: Bell, megaphone: Megaphone,
  message: MessageSquare, scroll: ScrollText, book: BookOpen, coins: Coins, gem: Gem, package: Package, backpack: Backpack,
  beer: Beer, food: Utensils, bed: Bed, ghost: Ghost, bug: Bug, bird: Bird, cat: Cat, dog: Dog, fish: Fish,
  biohazard: Biohazard, bomb: Bomb, axe: Axe, hammer: Hammer, anchor: Anchor, ship: Ship, gift: Gift, star: Star,
  trophy: Trophy, users: Users, user: User, "user-plus": UserPlus, hand: Hand, brain: Brain, activity: Activity,
  plus: Plus, minus: Minus, undo: RotateCcw, shuffle: Shuffle, image: Image, film: Film, feather: Feather, leaf: Leaf,
  bone: Bone, gavel: Gavel, scale: Scale, search: Search, terminal: Terminal,
};
export const ICON_NAMES = Object.keys(ICONS);

const EMOJI = {
  "⏮️": "skip-back", "⏭️": "skip-forward", "🌑": "moon", "💡": "lightbulb", "⚔️": "swords", "🎲": "dices", "🏳️": "flag",
  "☀️": "sun", "🌙": "moon", "🌗": "dusk", "⏹️": "stop", "🎯": "target", "🏛️": "castle", "🔥": "flame", "🎵": "music",
  "⚡": "zap", "✨": "sparkles",
};

/** Resolve a key's icon string to a Lucide component, or null for emoji / images. */
export function iconFor(icon) {
  if (!icon) return null;
  if (icon.startsWith("lucide:")) return ICONS[icon.slice(7)] ?? Sparkles;
  const name = EMOJI[icon];
  return name ? ICONS[name] : null;
}
export const isImageIcon = (icon) => !!icon && /^(https?:|\/|data:image)|\.(webp|png|jpe?g|svg|gif)$/i.test(icon);
