# Twin Beacons

A battle-arena game (MOBA) that you play in the browser. The place is the **Midnight Apple**: a dark New York of the 1930s where magic is real. Ghouls wear hats, a ghost train crosses the street, and something with too many legs sleeps under the canal. Three roads, two gangs, one long night. Play alone, or in one team with up to four friends. Break the towers and destroy the enemy Beacon before yours goes dark.

You start with almost nothing: you can walk and attack. Fight ghouls first. Abilities and other tools open slowly, one after another.

**The special thing: you get a Twin.** From level 7, press Space, and a ghost of you does your last 5 seconds again: the same steps, attacks and abilities. Press Space again, and you change places with it. It explodes where you stood. So you can attack from two sides, trick an enemy, or save yourself.

**[Play it here](https://temasarkisov.github.io/twin-beacons/)**

## How to run it on your computer

Download the project and open `index.html` in a browser. There is nothing to install or build.

You need a keyboard and a mouse or trackpad. You can walk with W A S D, with the right mouse button, or with two joysticks on the screen. The game works without internet too. Only playing with friends needs it.

On a phone, hold it on its side. The left thumb walks, the right thumb aims and attacks, and the abilities stand around it. The **Home** button takes you home, and a tap on the score shows the score table. On an iPhone, add the game to the Home Screen to play without the bars of the browser.

If the game runs slowly, open **Settings** and choose a lower graphics quality. "Auto" does this for you.

## Install it as an app

The online version can be an app on your computer, with its own icon and window. After the first visit it also opens without internet.

- **Chrome or Edge:** click **Install** in the game menu.
- **Safari on a Mac:** choose **File**, then **Add to Dock**.

With internet, the app always opens the newest version, so you never need to update it yourself. In Chrome and Edge the app and the browser share your progress. In Safari the app has its own progress.

## Play with friends

You and your friends play in one team against computer heroes. In **5v5** up to four friends can join you, in the other modes up to two.

1. Click **Play with friends** in the menu. You are the host now.
2. Click **Copy invite link** and send the link to your friends. During a match you can find it in the menu (Esc). They open it and choose a hero.
3. Click **Start the night**. A bot plays every free place.

Good to know:

- The match runs in the host's browser. If the host closes the page, the match ends for everybody. Using another tab is fine.
- If a friend leaves, a bot plays their hero. The friend can open the same link again and come back.
- The host chooses **3v3**, **5v5**, **Rush** or **Night Shift**. Only 1v1 is for one player.
- More than two friends? Choose **5v5** before they open the link. With 3v3, the room is full after two friends.
- Everybody has their own Twin, pacts and Swing.
- The menu does not pause a match with friends. There is also no slow motion, and the match goes on while you choose a pact. The cards are small then, so you can still play.
- Send a link from the online version of the game. A link from your own computer works only there.
- The browsers connect directly to each other, so players can technically see each other's internet (IP) address. Play with people you know.
- Some networks (offices, schools, some mobile networks and VPNs) block direct connections. Then the match goes over a small server of this game in Moscow. If that does not answer, it goes over a free public message server, a little slower. The game uses all ways at the same time and changes the way by itself, also in the middle of a match. The menu tells you which way you have.
- You do not wait for the host. Your hero, your attacks, abilities, relic and flask start at once, also with a slow connection. A shot that hits on your screen counts, and if you dodge in time on your screen, you are safe.
- Damage, money, your Twin and all other heroes come from the host, with the delay that you see in the corner at the bottom left. Under 150 ms is good. If it is more than 250 ms, turn off your VPN for the match: this helps the most.
- The small server only passes the messages on. How to make another one, for example nearer to your friends: [server/README.md](server/README.md).
- If the connection breaks or somebody refreshes the page, the game comes back by itself. The host clicks **Play with friends** again after a refresh. The invite link stays the same until the host leaves the room or closes the tab.
- It does not work? Both of you: click **Copy connection report** in the menu. It shows which way works and which does not. There are no internet addresses in it.
- Your button says **Connecting…** until your friend can see you. After that it says **Waiting for the host**.

Google, Cloudflare and Nextcloud servers tell the browsers their own internet address. The browsers find each other over the public message servers of [HiveMQ](https://www.hivemq.com/mqtt/public-mqtt-broker/), [shiftr.io](https://www.shiftr.io/try) and [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker). Everybody can listen there, so these messages are encrypted with a key that comes from the invite link.

## Controls

There are three ways to play. Choose one with the **Controls** button in the menu, or in **Settings**, also during a match. With friends, everybody can use their own way.

### Aimed controls, like in Brawl Stars

You walk with one hand and aim with the other, with a keyboard and a mouse or with joysticks.

| W A S D and mouse | Joysticks on the screen | Action |
|---|---|---|
| W A S D | Drag on the left side | Walk |
| Hold the left mouse button, let go | Drag on the right side, let go | Aim, then attack |
| Right mouse button | Move the stick back to the middle | Do not attack |
| Click a ghoul or a building | Tap the right side | This attack cannot miss, if the target is near enough |
| Hold Q E F R, let go | Drag the button of the ability, let go | Aim, then use an ability |
| Space | Tap its button | Your Twin. Press again to change places |
| Hold Shift, let go | Drag its button, let go | Your relic |
| C | Tap its button | Flask: heal yourself (2 drinks, it refills at home) |

**Attacks on heroes fly straight.** They do not follow anybody. Aim at the place where the hero will be. Walls stop your shots, and other enemies on the way can take the hit.

### Right-click controls, like in Dota and LoL

| Mouse and keys | Action |
|---|---|
| Right mouse button on the ground | Walk there. Hold it to follow the pointer |
| Right mouse button on an enemy | Follow this enemy and attack |
| A, then the left mouse button | Walk there and attack everything on the way |
| S | Stop, and do not attack |
| Hold Q W E R, let go | Aim, then use an ability |
| Space | Your Twin. Press again to change places |
| Hold D, let go | Your relic |
| F | Flask |

Here your basic attacks follow the enemy, also a hero. A hero who stands still attacks the closest enemy in reach. On a Mac, Ctrl and click is the right button too.

### Keys for all controls

| Key | Action |
|---|---|
| 1 2 3 | Sign a pact |
| B | Go home (stand still for 4 seconds) |
| P | Open or close the shop, at home or in the park |
| Tab | Hold to see the score table |
| Mouse wheel | Move the camera closer or farther |
| M | Sound on or off |
| Esc | Menu: pause, settings, leave the match |

## Heroes

- **Kaya, Ember Archer.** Shoots from far away. Weak up close.
- **Bram, Iron Doorman.** Fights up close, is hard to kill, and can stun enemies.
- **Sola, Frost Medium.** Strong abilities that slow and freeze. Can heal herself.
- **Nix, Ghost Blade.** Becomes invisible, strikes, and is gone. Best against weak enemies.
- **Juno, Night Nurse.** Heals and protects teammates.
- **Otto, Mad Inventor.** Builds an electric coil, pulls enemies together, and calls a death ray from the sky.
- **Ed, Star Novelist.** A writer from Edinburgh. Throws a hot haggis, drives a car that is not his, and releases a very big book, a little late. He also has a secret. Listen to what he says.
- **Efim, Sky Pilot.** Flies over walls, drops lost luggage on enemies, and calls a big plane that flies low over the street.
- **Ilya, Certified Charmer.** Attacks with roses and terrible pick-up lines. After his wink, enemies fall in love and walk to him. Every success puts a heart on his hammer, and his best weapon is the giant Hammer of Love, which falls from the sky.

Before a match you also choose one of five relics (for example a short jump or a shield) and an outfit.

## What opens at which level

| Level | New |
|---|---|
| 1 | Walk and attack |
| 2 | First ability |
| 3 | Shop |
| 4 | Flask |
| 5 | Second ability |
| 6 | The talent of your hero, and Swing |
| 7 | Your Twin |
| 8 | Third ability |
| 9 | First pact |
| 10 | Big ability |
| 11 | Relic |

The screen shows only what is open, and the next button that comes.

## What happens in a match

- **Three roads** run side by side, with a tower of each team on every road. Break one road tower, and you can attack the last tower and then the Beacon.
- **The Old Park** is the big forest between the roads. Trails go through it, so you can change the road quickly. Heroes run much faster on the trails when they are not fighting. Trees stop walking and shots. When you stand under a tree, its leaves become glassy.
- **Ghouls** walk down every road for both teams. The last hit on a ghoul gives you dollars. At the start this is worth much more than fights with heroes.
- **Your Twin** is ready again after about 26 seconds. Last hits, kills and Swing make it faster. The small film strip above the keys shows what the Twin will do.
- **Pacts.** At levels 9, 12, 15 and 18 you choose one of three pacts. There are 23, for example attacks that jump to a second enemy, a line of cold fire behind you, or two Twins. The game almost stops while you choose.
- **Swing** is your combo meter. Last hits, hits on heroes and close calls fill it. It has four steps: Warm, Hot, On fire and Possessed. Each step gives 10% more dollars from ghouls, and the city lights and the music get stronger.
- **The Night Express** is a ghost train that crosses the middle of all three roads. It comes at 4:30 and then about every minute. The bells ring before it. It destroys ghouls and hurts heroes, so stay off the track, or stun an enemy on it.
- **Gargoyles and Golems** stand in ritual circles in the park from 2:00. Destroy them for dollars. Golems also make you stronger for 75 seconds. Black Hounds make you faster, and the Widow (a very big spider) gives you a coat of silk, a shield.
- **Power-ups** appear on the canal from 3:00: speed, damage, healing or a shield.
- **The Warden** wakes up at 7:00. Defeat this big beast of bone and iron, and it walks down a road and breaks towers for your team. A new one wakes up 3:30 after the last one falls.
- **Blackout.** At 9:00, and then every 3:30, all towers fall asleep for 14 seconds. This is a good time to attack.

### More things in the park

They come one after another, so the first minutes stay calm. Later many of them happen at the same time. The list under the map shows what happens now, and an arrow shows where.

| First time | What | Why go there |
|---|---|---|
| 2:00 | **Money coffin** comes out of the ground | Stand next to it to open it. Sometimes it is not empty |
| 3:20 | **Madame Zora** opens her blue wagon | She sells artifacts |
| 4:10 | **Altars** wake up | Stand on one to light it. Your team gets more damage and dollars |
| 5:00 | **The Blind Tiger**, a secret bar, opens | The black market |
| 5:45 | **Bank truck** drives down a road | Break it open and take the money |
| 6:40 | **The Headless Horseman** rides around the park | Your whole team gets faster and stronger |
| 7:20 | **The Midnight Parade** walks down a road, with a giant cat balloon | It heals everybody near it |
| 8:10 | **The Night Peddler** | Three artifacts, very cheap. He leaves soon |
| 8:55 | **Blood moon** | Ghouls are faster and stronger, but their dollars count double |
| 9:50 | **Falling stars** | Run out of the circles, then collect the star dust |

In Rush everything comes two times sooner. In the Night Shift there are no altars, no truck, no Horseman and no parade.

## Shops in the park

Every shop is on the map two times, one time on each side. Walk into its circle and press P (or tap **Shop**).

- **Madame Zora sells 12 artifacts.** An artifact changes how you play: blue fires fly around you, a raven attacks for you, a star falls on your enemy, or you explode when you fall. You have two pockets for artifacts, next to your items. You can sell an artifact for half of its price.
- **The Blind Tiger is the black market.** Things there work at once: soup that heals you, gin that makes you strong, a powder that makes you invisible, a gang of three ghouls with guns, dynamite under the enemy ghouls, or masons who repair your tower.

Computer heroes go shopping there too.

## Items

- You have 6 item slots. You can buy parts and upgrades at home, or while you wait to come back after a defeat.
- There are 9 simple parts and 12 upgrades. Two parts make one upgrade. If you already own a part, the upgrade costs less.
- Each upgrade has a special effect.
- Click an item in your bar to sell it for 60% of its price.

## Match types and enemy skill

- **1v1.** You against one enemy hero.
- **3v3.** You and two computer teammates against three enemy heroes. A kill gives 85 dollars at level 1 and 15 more for each level of the enemy. Helping gives half of that. A match takes about 13 minutes.
- **5v5.** You and four computer teammates against five enemy heroes. Big team fights on three roads, about 11 minutes. The buildings and the Warden are much stronger than in 3v3.
- **Rush.** A fast 3v3, about 9 minutes. You reach new levels twice as fast, abilities are ready much sooner, and you get more pacts.
- **Night Shift.** You alone, or a team of three, against wave after wave of monsters. How long can your Beacon stand? A team meets twice as many monsters, and they are stronger. The game saves your best wave, alone and with friends.
- Enemy skill: Easy, Normal, Hard or Nightmare. New to this kind of game? Start on Easy.

After each match you get a grade and reputation points. Reputation opens new outfits. There are also 21 achievements. Your progress is saved in your browser.

## Tips

- Stay with your ghouls at the start. Make last hits, and do not run after heroes.
- Heroes who run in a straight line are easy to hit. Change your direction often.
- A pale yellow health bar means one attack from you will finish this ghoul.
- Use your abilities first, then press Space. The Twin uses them all again.
- Low on health? Send your Twin away first, then change places with it.
- Attack a tower only when your ghouls are near it. Each shot on you hurts more than the one before.
- In 3v3 and 5v5, your teammates leave last hits to you when you are close.

## How the code is organized

Plain JavaScript, no build step and no libraries. The files load in this order:

| File | What is inside |
|---|---|
| `js/data.js` | All numbers and texts: heroes, items, relics, map, enemy skill |
| `js/game.js` | The rules: movement, damage, ghouls, towers, Warden, blackout |
| `js/twin.js` | The Twin: it remembers the last seconds and plays them again |
| `js/street.js` | Pacts, Swing, the Night Express and the Night Shift |
| `js/park.js` | The Old Park: artifacts, shops, altars and the things that happen there |
| `js/bots.js` | How computer heroes think |
| `js/orders.js` | Everything a real player can tell their hero to do |
| `js/audio.js` | Settings, sound effects, announcer voice and jazz music (made in code, no sound files) |
| `js/post.js` | Final picture effects with WebGL: glow, old film colors, film grain |
| `js/world.js` | The city: ground, buildings, signs, gas light, rain, fog |
| `js/units.js` | Heroes, ghouls, towers, effects, health bars |
| `js/juice.js` | Extra effects: the Twin's look, the train, wet streets, roof posters, storm light |
| `js/forest.js` | The look of the park: trees, trails, shops, new monsters, the parade, the blood moon |
| `js/portraits.js` | Hero portraits and icons |
| `js/ui.js` | Menu, shop, score table, controls: keyboard, mouse, right click and joysticks |
| `js/relay.js` | The connection to a friend: direct and over message servers, lost messages, changing the way |
| `js/net.js` | Playing with friends: room, connection, sending the match |
| `js/lag.js` | Hides the delay: a guest sees their own actions at once, and the host counts hits by what the guest saw |
| `js/pwa.js` | The game as an app: the Install button |
| `js/main.js` | Starting and ending a match, the main loop |
| `css/style.css` | The look of the menus and panels |
| `css/mobile.css` | Other places and sizes for a phone. Nothing in it changes the game on a computer |
| `sw.js` | Saves a copy of the game, so it opens without internet |
| `manifest.webmanifest` | Name, icon and window of the installed app |
| `server/` | How to make an own server for faster matches with friends. The game works without it too |
| `fonts/`, `icons/` | The three fonts (SIL Open Font License) and the app icons |

**New file in the game?** Add it to the list in `sw.js` too. Without this, the game does not work offline.

To change the balance, start with `js/data.js`.

In the code some names are older than the story: a `creep` or drone is a ghoul, a `gadget` is a relic, a `mod` is a pact, a `paint` is an outfit, `flow` is Swing, and `scrap` and `enforcer` are the Gargoyle and the Golem. The browsers of friends send these names to each other, so they stay.
