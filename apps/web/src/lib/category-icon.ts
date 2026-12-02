import {
  AirplaneTiltIcon,
  ArmchairIcon,
  BabyIcon,
  BankIcon,
  BarbellIcon,
  BathtubIcon,
  BedIcon,
  BeerBottleIcon,
  BicycleIcon,
  BirdIcon,
  BookOpenIcon,
  BreadIcon,
  BriefcaseIcon,
  BusIcon,
  CakeIcon,
  CameraIcon,
  CarIcon,
  CatIcon,
  CigaretteIcon,
  CoffeeIcon,
  CowIcon,
  CreditCardIcon,
  CurrencyBtcIcon,
  CurrencyDollarIcon,
  CurrencyEurIcon,
  DeviceMobileIcon,
  DiamondIcon,
  DogIcon,
  DropIcon,
  EyeglassesIcon,
  FactoryIcon,
  FilmStripIcon,
  FireIcon,
  FirstAidKitIcon,
  FishIcon,
  FlowerTulipIcon,
  ForkKnifeIcon,
  GameControllerIcon,
  GasPumpIcon,
  GiftIcon,
  GlobeIcon,
  GraduationCapIcon,
  GuitarIcon,
  HandCoinsIcon,
  HandshakeIcon,
  HeadphonesIcon,
  HeartIcon,
  HouseIcon,
  JarIcon,
  LaptopIcon,
  LetterCirclePIcon,
  LightbulbIcon,
  MoneyIcon,
  MountainsIcon,
  MusicNotesIcon,
  PaletteIcon,
  PercentIcon,
  PhoneIcon,
  PiggyBankIcon,
  PillIcon,
  PizzaIcon,
  PottedPlantIcon,
  ReceiptIcon,
  ScissorsIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SparkleIcon,
  StethoscopeIcon,
  SubwayIcon,
  TShirtIcon,
  TelevisionSimpleIcon,
  TicketIcon,
  TrainIcon,
  TreeIcon,
  TreePalmIcon,
  TruckIcon,
  VaultIcon,
  WalletIcon,
  WashingMachineIcon,
  WineIcon,
  WrenchIcon,
  type Icon,
} from "@phosphor-icons/react";

import { topCategoryOf } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// ZenMoney names a category's icon by an id such as `1001_bunch_ingredients`. Its own artwork
// for the id comes first: it is the icon the user picked in ZenMoney (used with ZenMoney's
// permission, NOTICE.md). Each file is one colour, drawn through a mask in the chip's colour.
// `?no-inline` keeps each a separate hashed file rather than a data URL in the bundle.
const ASSET_FILES = import.meta.glob<string>("../shared/zenmoney-assets/categories/a*.svg", {
  query: "?no-inline",
  import: "default",
  eager: true,
});

// The files are named `a<icon id>.svg`.
const ASSETS = new Map(
  Object.entries(ASSET_FILES).map(([path, url]) => [
    path.slice(path.lastIndexOf("/") + 2, -".svg".length),
    url,
  ]),
);

/** The URL of ZenMoney's own artwork for a category icon id, or undefined when there is none. */
export function categoryIconAsset(iconId: string | null): string | undefined {
  return iconId === null ? undefined : ASSETS.get(iconId);
}

// Our own reading of the common ids as Phosphor icons, for an id ZenMoney's artwork lacks.
const ICONS: Readonly<Partial<Record<string, Icon>>> = {
  "1001_bunch_ingredients": ShoppingCartIcon,
  "1002_diningroom": ForkKnifeIcon,
  "1003_bottle_of_water": DropIcon,
  "1004_wine_bottle": WineIcon,
  "1006_pizza": PizzaIcon,
  "1007_hamburger": ForkKnifeIcon,
  "1008_lunch": ForkKnifeIcon,
  "1009_deliver": TruckIcon,
  "1014_bakery": BreadIcon,
  "1016_coffee_cup": CoffeeIcon,
  "1017_coffee_outdoor": CoffeeIcon,
  "1018_meat": CowIcon,
  "1019_milk": JarIcon,
  "2001_beer": BeerBottleIcon,
  "2003_film_reel": FilmStripIcon,
  "2005_birthday": CakeIcon,
  "2007_controller": GameControllerIcon,
  "2008_books": BookOpenIcon,
  "2014_tickets": TicketIcon,
  "2501_hand_biceps": BarbellIcon,
  "2505_paint_palette": PaletteIcon,
  "2506_fitness": BarbellIcon,
  "2507_guitar": GuitarIcon,
  "2508_headphones": HeadphonesIcon,
  "3001_bus2": BusIcon,
  "3002_cars": CarIcon,
  "3003_bicycle": BicycleIcon,
  "3003_gas_station": GasPumpIcon,
  "3004_taxi": CarIcon,
  "3005_train": TrainIcon,
  "3007_metro": SubwayIcon,
  "3008_car_repair": WrenchIcon,
  "3010_bus": BusIcon,
  "3501_gas_station": GasPumpIcon,
  "3502_work": WrenchIcon,
  "3503_parking": LetterCirclePIcon,
  "3504_hotel": BedIcon,
  "3505_gasoline": GasPumpIcon,
  "4001_airport": AirplaneTiltIcon,
  "4002_beach": TreePalmIcon,
  "4501_phone2": PhoneIcon,
  "5001_coat": TShirtIcon,
  "5004_barbers_scissors": ScissorsIcon,
  "5006_shopping": ShoppingBagIcon,
  "5007_cosmetic": SparkleIcon,
  "5008_glasses": EyeglassesIcon,
  "5009_rings": DiamondIcon,
  "5013_jeans": TShirtIcon,
  "5014_dress": TShirtIcon,
  "5401_exterior": HouseIcon,
  "5402_bath": BathtubIcon,
  "5407_gas": FireIcon,
  "5409_water": DropIcon,
  "5501_armchair": ArmchairIcon,
  "5502_retro_tv": TelevisionSimpleIcon,
  "5505_laptop": LaptopIcon,
  "5506_mobile": DeviceMobileIcon,
  "5507_lamp": LightbulbIcon,
  "5509_camera": CameraIcon,
  "5510_potted_plant": PottedPlantIcon,
  "5511_washing_machine": WashingMachineIcon,
  "6001_children": BabyIcon,
  "6002_stroller": BabyIcon,
  "6501_doctor_suitecase": FirstAidKitIcon,
  "6502_pill": PillIcon,
  "6503_doctor": StethoscopeIcon,
  "6504_heart": HeartIcon,
  "6505_smoking": CigaretteIcon,
  "6508_pill_glass": PillIcon,
  "7001_gift": GiftIcon,
  "7002_charity": HandCoinsIcon,
  "7002_literature": GraduationCapIcon,
  "7501_tree": TreeIcon,
  "7503_flower": FlowerTulipIcon,
  "7505_mountain_courort": MountainsIcon,
  "7901_cat": CatIcon,
  "7902_dog": DogIcon,
  "7903_fish": FishIcon,
  "7904_parrot": BirdIcon,
  "8002_globe": GlobeIcon,
  "8003_internet_explorer": GlobeIcon,
  "8004_musical": MusicNotesIcon,
  "8501_factory": FactoryIcon,
  "8503_handshake": HandshakeIcon,
  "9001_cash_receiving": MoneyIcon,
  "9002_money_bag": HandCoinsIcon,
  "9003_banknotes": MoneyIcon,
  "9004_wallet": WalletIcon,
  "9006_safe": VaultIcon,
  "9007_tax": ReceiptIcon,
  "9008_give_money": HandCoinsIcon,
  "9009_credit_card": CreditCardIcon,
  "9010_coin_piggy": PiggyBankIcon,
  "9011_mortgage": HouseIcon,
  "9012_credit": BankIcon,
  "9013_portfolio": BriefcaseIcon,
  "9014_percentage": PercentIcon,
  "9501_dollar": CurrencyDollarIcon,
  "9502_euro": CurrencyEurIcon,
  "9503_bitcoin": CurrencyBtcIcon,
};

/** Our Phosphor reading of a category's icon id, else its parent's. Prefer `categoryGlyph`. */
export function categoryIcon(tag: Tag, tagsById: ReadonlyMap<string, Tag>): Icon | undefined {
  const own = tag.icon === null ? undefined : ICONS[tag.icon];
  const top = topCategoryOf(tag, tagsById).icon;
  return own ?? (top === null ? undefined : ICONS[top]);
}

/**
 * What a category's chip draws: ZenMoney's artwork for its icon id, else our Phosphor reading of
 * the id, first for the category and then for its parent. Undefined means the chip shows the
 * category's initial.
 */
export type CategoryGlyph =
  | { readonly kind: "asset"; readonly url: string }
  | { readonly kind: "icon"; readonly icon: Icon };

export function categoryGlyph(
  tag: Tag,
  tagsById: ReadonlyMap<string, Tag>,
): CategoryGlyph | undefined {
  for (const id of [tag.icon, topCategoryOf(tag, tagsById).icon]) {
    if (id === null) continue;
    const url = ASSETS.get(id);
    if (url !== undefined) return { kind: "asset", url };
    const icon = ICONS[id];
    if (icon !== undefined) return { kind: "icon", icon };
  }
  return undefined;
}
