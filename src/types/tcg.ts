export type CardColor = 'Red' | 'Green' | 'Blue' | 'Purple' | 'Black' | 'Yellow';

export type CardType = 'Leader' | 'Character' | 'Event' | 'Stage' | 'DON!!';

export type Rarity = 'L' | 'C' | 'UC' | 'R' | 'SR' | 'SEC' | 'SP' | 'TR' | 'P';

export type VariantType =
  | 'Normal'
  | 'Parallel'
  | 'Alt Leader'
  | 'SP'
  | 'Manga'
  | 'Jolly Roger Foil';

export type SetSeries =
  | 'Booster'
  | 'Extra Booster'
  | 'Premium Booster'
  | 'Starter Deck'
  | 'Promo';

export type CardLanguage = 'EN' | 'JP';

export interface CardSet {
  id: string;
  code: string;
  name: string;
  series: SetSeries;
  releaseDate: string;
  accentColor: string;
  tagline: string;
  packId?: string;
  apiKind?: 'set' | 'deck';
}

export interface CardVariant {
  id: string;
  variantType: VariantType;
  label: string;
  isAltArt: boolean;
  imageUrl?: string;
  fallbackImageUrl?: string;
  marketPrice?: number | null;
}

export interface CardItem {
  id: string;
  setId: string;
  cardNumber: string;
  name: string;
  cardType: CardType;
  colors: CardColor[];
  rarity: Rarity;
  cost?: number;
  power?: number;
  counter?: number;
  life?: number;
  attribute?: string;
  traits: string[];
  effect: string;
  variants: CardVariant[];
}

export interface FlattenedVariant {
  variantId: string;
  card: CardItem;
  variant: CardVariant;
}

/** key: `${variantId}::${language}` -> quantity */
export type CollectionMap = Record<string, number>;

export type OwnershipFilter = 'all' | 'owned' | 'missing' | 'duplicates' | 'wishlist';

export interface FilterState {
  search: string;
  setId: string; // 'ALL' or set.id
  color: CardColor | 'ALL';
  rarity: Rarity | 'ALL';
  variantType: VariantType | 'ALL';
  ownership: OwnershipFilter;
  language: CardLanguage;
}
