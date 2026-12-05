/**
 * The name on a gas station's pole sign: one invented word from a list of plain words of the coast (a bird, a tree, a stretch of shore, a stone), drawn from the stop's own hash (`SALT_NAME`), in capitals of the letters the
 * sign's face has (`signFont.ts`: A to Z). A name is English and is never translated (`i18n/catalog.ts` keeps names so). No word here is a fuel company's: `test/roadside/stationNames.test.ts` holds the list against the
 * well-known brands, and a collision is dropped from the list, not renamed in the test.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { SALT_NAME } from "./tunables.js";

export const STATION_WORDS: readonly string[] = [
  "ALDER", "ASPEN", "BRINE", "CAIRN", "CEDAR", "CLIFF", "COVE", "CREST", "DRIFT", "DUNE", "EDDY", "ELDER",
  "FERN", "FJORD", "FLINT", "FOAM", "GANNET", "GLEN", "HARROW", "HEATH", "HERON", "HOLLOW", "JUNIPER", "KELP",
  "KESTREL", "KNOLL", "LARCH", "LUPINE", "MARROW", "MARSH", "MERLIN", "MOSS", "OSPREY", "OTTER", "PEBBLE", "PLOVER",
  "QUILL", "RAVEN", "REEF", "RIDGE", "SALAL", "SEDGE", "SHOAL", "SKIFF", "SORREL", "SPRUCE", "STORM", "SWALLOW",
  "TALUS", "TERN", "THISTLE", "TIMBER", "TROUT", "TWINE", "WILLOW", "WREN", "YARROW", "BRACKEN", 
  "FOGBANK", "GRAYLING", "HEMLOCK", "INLET", "LICHEN", "MUSSEL", "OYSTER", "PETREL", "REDWIND", "SANDBAR", 
  "UPLAND", "VIOLET", "WRACK", "ZEPHYR", "AGATE", "BASALT", "COBBLE", "DAMSON", "EGRET", "FALCON", "GRANITE", "HAZEL",
  "ALPINE", "ARBUTUS", "BARNACLE", "BEACON", "BIRCH", "BLUFF", "BOULDER", "BRAMBLE", "BROOK", "BUNTING", "CAMAS", "CANYON", "CATKIN", "CHERT", "CLOVER", "COPPICE",
  "CURLEW", "CYPRESS", "DELTA", "DIPPER", "DOVETAIL", "DRIZZLE", "EAGLET", "ELKHORN", "ESTUARY", "FIRTH", "FLICKER", "FORGE", "GARNET", "HALIBUT", "HARBORY",
  "HAWTHORN", "HILLSIDE", "IVORY", "JASPER", "JETTY", "KINGLET", "LAGOON", "LANTERN", "LEDGE", "LINNET", "LOGJAM", "LOON", "MALLARD", "MAPLE", "MEADOW",
  "MISTRAL", "MORAINE", "MURRELET", "NETTLE", "NUTHATCH", "OAKUM", "ORCHARD", "OXBOW", "PADDLE", "PINNACLE", "POPLAR", "PUFFIN", "QUARRY", "RAPIDS", "RUSHES",
  "SCOTER", "SEALANE", "SHINGLE", "SILVER", "SKYLARK", "SLOUGH", "SNOWBERY", "SPINDLE", "STERN", "SUNDEW", "TAMARACK", "TEAL", "THRUSH",
  "TIDEWAY", "TOWHEE", "TRESTLE", "TUNDRA", "VERBENA", "VESPER", "WAYPOINT", "WIGEON", "WINDROW", "WOODLARK", "YEW",
] as const;

/** The name of a stop from its hash. */
export function stationName(hash: number): string {
  let h = Math.imul((hash | 0) ^ SALT_NAME, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  const n = STATION_WORDS.length;
  const k = (h >>> 0) / 4294967296;
  return STATION_WORDS[Math.floor(k * n)] as string;
}
