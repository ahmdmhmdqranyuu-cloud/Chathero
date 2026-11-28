export type HairStyle = 'short' | 'mohawk' | 'afro' | 'headband';

export interface ClubKit {
  id: string;
  nameAr: string;
  primary: string;
  secondary: string;
  shorts: string;
  socks: string;
}

export interface HeroProfile {
  name: string;
  number: number;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  kitId: string;
}

export type ObjectiveType =
  | 'score'
  | 'top_corner'
  | 'curved'
  | 'max_passes'
  | 'hero_score'
  | 'hero_assist'
  | 'header_volley';

export interface LevelObjective {
  id: string;
  descriptionAr: string;
  type: ObjectiveType;
  maxPasses?: number;
}

export type ActorRole = 'hero' | 'teammate' | 'defender' | 'keeper';

export interface ActorSpawn {
  id: string;
  role: ActorRole;
  x: number;
  z: number;
  number: number;
  patrolOffsetX?: number;
  patrolOffsetZ?: number;
  patrolSpeed?: number;
  patrolPhase?: number;
}

export type StadiumMood = 'day' | 'dusk' | 'night';

export interface LevelDef {
  id: number;
  season: number;
  episode: number;
  seasonNameAr: string;
  titleAr: string;
  subtitleAr: string;
  scoreHome: number;
  scoreAway: number;
  minute: number;
  heroTeamNameAr: string;
  opponentNameAr: string;
  opponentPrimary: string;
  opponentSecondary: string;
  stadiumMood: StadiumMood;
  ballStart: { x: number; z: number };
  startCarrierId: string;
  actors: ActorSpawn[];
  objectives: LevelObjective[];
  keeperSkill: number; // 0.35 (rookie) to 0.92 (world class)
  hintAr: string;
}

export interface GameProgress {
  unlockedLevelId: number;
  starsByLevel: Record<number, number>;
  objectivesByLevel: Record<number, string[]>;
  hearts: number;
  maxHearts: number;
  coins: number;
  totalGoals: number;
  totalAssists: number;
  hero: HeroProfile;
}

export type GameScreen = 'title' | 'career' | 'customize' | 'playing';
export type PlayModal = 'none' | 'paused' | 'goal' | 'fail';

export type FailReason =
  | 'saved'
  | 'intercepted'
  | 'post_out'
  | 'wide'
  | 'over'
  | 'out_of_bounds';

export interface PlayOutcome {
  isGoal: boolean;
  failReason?: FailReason;
  starsEarned: number;
  completedObjectiveIds: string[];
  isTopCorner: boolean;
  isCurved: boolean;
  isHeaderOrVolley: boolean;
  passesUsed: number;
  heroScored: boolean;
  heroAssisted: boolean;
}

export interface HudSnapshot {
  levelId: number;
  passesUsed: number;
  canRewind: boolean;
  rewindCount: number;
  isAiming: boolean;
  isBallInFlight: boolean;
  aimTargetType: 'none' | 'pass' | 'through' | 'goal';
  aimTargetName?: string;
  aimCurveLabel?: string;
  carrierIsHero: boolean;
}
