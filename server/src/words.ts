// Built-in word bank. Lives only on the server so no client can read it.
// Each category lists words by difficulty, separated by "|".

import type { CategoryMeta } from "../../shared/protocol.js";

interface RawCategory {
  id: string;
  name: string;
  emoji: string;
  easy: string;
  medium: string;
  hard: string;
}

const RAW: RawCategory[] = [
  {
    id: "animals",
    name: "Animals",
    emoji: "🦒",
    easy: "cat|dog|fish|bird|cow|pig|horse|duck|frog|snake|lion|elephant|giraffe|monkey|rabbit|turtle|bear|mouse|sheep|chicken|owl|shark",
    medium: "penguin|octopus|kangaroo|zebra|crocodile|flamingo|hedgehog|peacock|camel|dolphin|squirrel|bat|crab|snail|butterfly|spider|jellyfish|koala|parrot|deer",
    hard: "platypus|chameleon|narwhal|sloth|armadillo|porcupine|seahorse|axolotl|anteater|pufferfish|walrus|lobster",
  },
  {
    id: "gaming",
    name: "Gaming",
    emoji: "🎮",
    easy: "controller|joystick|dice|chess|playing cards|coin|trophy|headset|arcade machine|treasure chest|sword|shield|potion|dragon|castle|keyboard|game over|level up",
    medium: "boss fight|health bar|power-up|respawn|loading screen|speedrun|cheat code|extra life|checkpoint|pixel art|game console|rage quit|portal|laser gun|dungeon|Pac-Man|Tetris|Minecraft|Poké Ball|Space Invaders|Angry Birds|racing game",
    hard: "lag|battle royale|skill tree|side quest|cutscene|glitch|noob|achievement|hitbox|critical hit|mini-map|controller drift|final boss|tutorial",
  },
  {
    id: "movies",
    name: "Movies",
    emoji: "🎬",
    easy: "Jaws|Titanic|Frozen|Shrek|Toy Story|Finding Nemo|The Lion King|Cars|Up|Star Wars|Harry Potter|Ghostbusters|King Kong|Godzilla|Jurassic Park|The Wizard of Oz|E.T.|Home Alone",
    medium: "Back to the Future|The Matrix|Pirates of the Caribbean|Ratatouille|Minions|Kung Fu Panda|Monsters, Inc.|Inside Out|Spirited Away|Indiana Jones|The Little Mermaid|Beauty and the Beast|Aladdin|Pinocchio|Coco|Jumanji|Men in Black|Moana",
    hard: "Inception|The Shining|Psycho|Gravity|Interstellar|Avatar|Barbie|Oppenheimer|The Truman Show|Groundhog Day|Edward Scissorhands|Gladiator|WALL-E|Dune",
  },
  {
    id: "superheroes",
    name: "Superheroes",
    emoji: "🦸",
    easy: "Superman|Batman|Spider-Man|Wonder Woman|Hulk|Iron Man|Captain America|Thor|The Flash|cape|mask|superpower|laser eyes|villain|sidekick",
    medium: "Aquaman|Black Panther|Wolverine|Deadpool|Catwoman|the Joker|Ant-Man|Hawkeye|Groot|Venom|Batmobile|Thor's hammer|Captain Marvel|Doctor Strange|Robin|secret identity|invisibility|super strength",
    hard: "Green Lantern|Silver Surfer|Ghost Rider|Thanos|Magneto|Storm|Nightcrawler|Kryptonite|Daredevil|Doctor Octopus|Infinity Gauntlet|Bat-Signal|Shazam",
  },
  {
    id: "food",
    name: "Food",
    emoji: "🍕",
    easy: "pizza|burger|hot dog|ice cream|banana|apple|cake|donut|cookie|sandwich|egg|cheese|carrot|watermelon|popcorn|taco|spaghetti|french fries|cupcake|lollipop",
    medium: "sushi|pancakes|broccoli|pineapple|burrito|pretzel|croissant|avocado|corn on the cob|birthday cake|milkshake|cotton candy|strawberry|mushroom|chocolate bar|bacon|soup|cereal",
    hard: "dumplings|lasagna|ramen|kebab|fondue|nachos|pomegranate|artichoke|baguette|fortune cookie|gingerbread man|waffle|sundae|pickle",
  },
  {
    id: "sports",
    name: "Sports",
    emoji: "⚽",
    easy: "soccer|basketball|tennis|golf|baseball|swimming|boxing|bowling|skateboarding|skiing|surfing|running|football|volleyball|ping pong|karate",
    medium: "hockey|archery|fencing|wrestling|cycling|gymnastics|snowboarding|badminton|rugby|sumo wrestling|high jump|marathon|diving|horse racing|rock climbing|figure skating|cricket|yoga",
    hard: "curling|water polo|javelin|pole vault|triathlon|lacrosse|polo|synchronized swimming|bobsled|hurdles|darts|rowing|parkour",
  },
  {
    id: "objects",
    name: "Everyday Objects",
    emoji: "🪑",
    easy: "chair|table|lamp|cup|clock|phone|key|book|pencil|scissors|umbrella|toothbrush|glasses|door|bed|spoon|fork|sock|shoe|hat|backpack|TV",
    medium: "hairdryer|toaster|ladder|bucket|broom|light bulb|headphones|remote control|stapler|paperclip|vacuum cleaner|washing machine|mirror|candle|envelope|wallet|alarm clock|trash can|pillow|calculator",
    hard: "thermometer|plunger|hourglass|doorbell|tape measure|coat hanger|extension cord|magnifying glass|rubber band|safety pin|compass|padlock|mousetrap",
  },
  {
    id: "places",
    name: "Places",
    emoji: "🗺️",
    easy: "beach|school|hospital|farm|zoo|park|castle|island|desert|jungle|volcano|igloo|playground|library|airport|supermarket|mountain",
    medium: "Eiffel Tower|pyramid|lighthouse|haunted house|space station|cave|waterfall|circus|bowling alley|train station|Statue of Liberty|Great Wall of China|aquarium|gas station|museum|prison|campsite|North Pole",
    hard: "Stonehenge|Leaning Tower of Pisa|Mount Rushmore|Big Ben|Colosseum|Grand Canyon|Las Vegas|Venice|Atlantis|Area 51|Bermuda Triangle|Hollywood sign|Taj Mahal",
  },
  {
    id: "jobs",
    name: "Jobs",
    emoji: "👩‍🚒",
    easy: "doctor|teacher|firefighter|police officer|chef|farmer|astronaut|pilot|artist|dentist|nurse|clown|pirate|king|queen|builder|mail carrier",
    medium: "plumber|scientist|magician|lifeguard|photographer|mechanic|waiter|barber|cowboy|detective|painter|musician|judge|zookeeper|gardener|DJ|baker|ninja",
    hard: "archaeologist|lumberjack|beekeeper|electrician|surgeon|referee|ballerina|conductor|tattoo artist|mime|librarian|sculptor|stunt double|news anchor",
  },
  {
    id: "memes",
    name: "Internet Memes",
    emoji: "😂",
    easy: "selfie|emoji|hashtag|thumbs up|facepalm|cat video|Wi-Fi signal|mic drop|shrug|skull emoji|crying-laughing emoji|loading wheel|404 error|dab|bottle flip|like button",
    medium: "Rickroll|Doge|Nyan Cat|Grumpy Cat|This Is Fine|Trollface|Stonks|floss dance|ice bucket challenge|planking|Keyboard Cat|Surprised Pikachu|Gangnam Style|Big Chungus|rage comic|Success Kid|unboxing video|influencer",
    hard: "Distracted Boyfriend|Galaxy Brain|Woman Yelling at Cat|Is This a Pigeon?|Two Buttons|Dramatic Chipmunk|Coffin Dance|Mocking SpongeBob|Harlem Shake|Dancing Baby|Forever Alone|Disaster Girl|Vibing Cat|NPC",
  },
  {
    id: "activities",
    name: "Activities",
    emoji: "🪁",
    easy: "sleeping|cooking|dancing|reading|singing|fishing|camping|painting|jumping rope|flying a kite|building a sandcastle|brushing teeth|shopping|laughing|crying|sneezing|juggling|hugging|bubble bath",
    medium: "gardening|knitting|skydiving|sunbathing|snowball fight|karaoke|birthday party|playing guitar|bungee jumping|picnic|hula hoop|walking the dog|taking a shower|doing laundry|roller skating|blowing bubbles|pillow fight|magic trick",
    hard: "meditating|procrastinating|sleepwalking|daydreaming|hiccuping|sleep talking|moonwalking|stargazing|window shopping|binge-watching|tightrope walking|belly flop|photobombing",
  },
  {
    id: "funny",
    name: "Random Funny Things",
    emoji: "🤪",
    easy: "banana peel|rubber duck|whoopee cushion|clown nose|unicorn|toilet|alien|ghost|robot|zombie|mummy|snowman|dinosaur|mermaid|vampire|poop emoji|cactus|smelly sock",
    medium: "dancing hot dog|sock puppet|pineapple pizza|cat in a box|burnt toast|bad hair day|flying pig|tooth fairy|lawn flamingo|garden gnome|toupee|evil twin|bigfoot|Loch Ness Monster|kraken|alien abduction|chicken in a suit|fart",
    hard: "existential crisis|midlife crisis|awkward silence|brain freeze|food coma|Monday morning|wet sock|stubbed toe|déjà vu|pet rock|sentient sandwich|wedgie|dad joke|dog ate my homework",
  },
];

export interface WordEntry {
  word: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface WordCategory {
  id: string;
  name: string;
  emoji: string;
  words: WordEntry[];
}

const split = (s: string) =>
  s
    .split("|")
    .map((w) => w.trim())
    .filter(Boolean);

export const CATEGORIES: WordCategory[] = RAW.map((c) => ({
  id: c.id,
  name: c.name,
  emoji: c.emoji,
  words: [
    ...split(c.easy).map((word) => ({ word, difficulty: "easy" as const })),
    ...split(c.medium).map((word) => ({ word, difficulty: "medium" as const })),
    ...split(c.hard).map((word) => ({ word, difficulty: "hard" as const })),
  ],
}));

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export const CATEGORY_META: CategoryMeta[] = CATEGORIES.map((c) => ({
  id: c.id,
  name: c.name,
  emoji: c.emoji,
  count: c.words.length,
}));

export const TOTAL_WORDS = CATEGORIES.reduce((n, c) => n + c.words.length, 0);
