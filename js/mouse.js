(function () {
  'use strict';
  const jokes = [
    ["Tes câbles coûtent un fromage ? Parfait, je commence par les plus dispendieux.", "Your cables cost a wheel of cheese? Perfect. I'll start with the expensive ones."],
    ["Pas de fromage ? Je déménage dans ton subwoofer. J'aime les logements avec vibrations incluses.", "No cheese? I'm moving into your subwoofer. I like apartments with vibration included."],
    ["La mousse de ton sofa a un goût très chaleureux. C'est ça, le son de salon ?", "Your sofa foam tastes very warm. Is that what they call living-room sound?"],
    ["Je ne grignote pas tes câbles : je leur donne une signature sonore plus mordante.", "I'm not chewing your cables. I'm giving them a sound signature with more bite."],
    ["Ton câble en argent manque un peu de sel. Tu aurais une version au cheddar ?", "Your silver cable needs salt. Do you have a cheddar edition?"],
    ["J'ai mis du fromage dans le caisson clos. Maintenant, ses basses sont bien affinées.", "I put cheese in the sealed enclosure. Now the bass is perfectly aged."],
    ["Pourquoi je dors près du sub ? Parce que le grave me berce, et le loyer est bas.", "Why do I sleep by the sub? The bass rocks me to sleep, and the rent is low."],
    ["Ton système descend à 15 Hz. Moi, je descends à la cuisine.", "Your system goes down to 15 Hz. I go down to the kitchen."],
    ["Un audiophile m'a offert un câble directionnel. Je l'ai mangé dans les deux sens.", "An audiophile gave me a directional cable. I ate it in both directions."],
    ["Je fais le rodage de tes câbles. Avec les dents, ça va plus vite.", "I'm breaking in your cables. Teeth make the process much faster."],
    ["Tu cherches le point d'écoute idéal ? Moi aussi. J'ai entendu le frigo s'ouvrir.", "Looking for the sweet spot? Me too. I heard the fridge open."],
    ["J'ai un traitement acoustique naturel : je mange seulement les réflexions au fromage.", "My acoustic treatment is natural. I only eat cheese-flavored reflections."],
    ["Le sweet spot, c'est bien. Le cheese spot, c'est mieux.", "The sweet spot is nice. The cheese spot is better."],
    ["Ton ampli chauffe ? Excellent, ma fondue est presque prête.", "Your amplifier runs hot? Excellent. My fondue is almost ready."],
    ["J'ai testé le câble haut de gamme à l'aveugle. Même dans le noir, il se grignote très bien.", "I blind-tested the high-end cable. Even in the dark, it chews beautifully."],
    ["Je préfère les basses rondes. Les basses carrées se coincent dans mes moustaches.", "I prefer round bass. Square bass gets stuck in my whiskers."],
    ["Tu as inversé la polarité ? C'est pour ça que mon fromage s'éloigne !", "Did you reverse polarity? That explains why my cheese is moving away!"],
    ["Mon égaliseur préféré ? Plus de fromage, moins de pièges.", "My favorite equalizer? More cheese, fewer traps."],
    ["J'ai demandé du grave propre. Tu peux donc passer l'aspirateur sous le sub.", "I asked for clean bass. You can start by vacuuming under the sub."],
    ["Ton sub est scellé ? Dommage, j'avais déjà signé le bail.", "Your sub is sealed? Too bad. I'd already signed the lease."],
    ["Le facteur Q de mon fromage est excellent : Q comme quantité.", "My cheese has an excellent Q factor. Q stands for quantity."],
    ["J'ai fait un test ABX : A pour appétit, B pour brie, X pour portions XXL.", "I ran an ABX test: A for appetite, B for brie, X for XL helpings."],
    ["Un câble sans oxygène ? Moi, je préfère un garde-manger sans porte.", "An oxygen-free cable? I'd rather have a pantry without a door."],
    ["Je ne crée pas de distorsion. C'est mon ventre qui fait des harmoniques.", "I'm not creating distortion. My stomach is adding harmonics."],
    ["Avec deux subs, tu réduis les creux. Avec deux fromages, tu réduis ma mauvaise humeur.", "Two subs reduce the dips. Two cheeses reduce my bad mood."],
    ["Ton salon a un mode à 40 Hz. Le mien a un mode collation permanent.", "Your room has a 40 Hz mode. Mine has a permanent snack mode."],
    ["J'ai déplacé le sub de deux centimètres. Mon studio est maintenant un duplex.", "I moved the sub two centimeters. My studio is now a duplex."],
    ["Tu appelles ça une enceinte ? Moi, j'appelle ça un garde-manger mal ventilé.", "You call that a speaker cabinet? I call it a poorly ventilated pantry."],
    ["Mes moustaches mesurent les basses. Elles ne sont pas calibrées, mais elles frétillent.", "My whiskers measure bass. They aren't calibrated, but they do wiggle."],
    ["Le microphone est omnidirectionnel. Mon appétit aussi.", "The microphone is omnidirectional. So is my appetite."],
    ["Le son est transparent, mais je vois encore très bien le prix des câbles.", "The sound is transparent, but I can still see the price of those cables."],
    ["Je mange la mousse du sofa pour améliorer l'absorption. Tu pourras dire merci après la sieste.", "I'm eating the sofa foam to improve absorption. You can thank me after your nap."],
    ["Un caisson en coin, c'est du renforcement. Une souris en coin, c'est une négociation de fromage.", "A sub in a corner means reinforcement. A mouse in a corner means cheese negotiations."],
    ["J'ai trouvé un trou dans la réponse. Je peux y cacher une meule ?", "I found a hole in the response. Can I hide a cheese wheel in it?"],
    ["Pourquoi tant de watts ? Mon ventre gargouille déjà sans amplificateur.", "Why so many watts? My stomach already rumbles without an amplifier."],
    ["Ton ampli est classe A. Mon fromage est classe miam.", "Your amplifier is Class A. My cheese is Class Yum."],
    ["Je ne suis pas un bruit parasite. Je suis une invitée en haute fidélité.", "I'm not unwanted noise. I'm a high-fidelity guest."],
    ["Le meilleur filtre passe-bas ? La porte du frigo quand je passe en dessous.", "The best low-pass filter? The fridge door when I slip underneath."],
    ["Ma réponse à ton assiette de fromage vide ? Plate. Très plate.", "My response to your empty cheese plate is flat. Very flat."],
    ["Tes basses sont profondes. Tes poches l'étaient avant les câbles.", "Your bass is deep. Your pockets were too, before those cables."],
    ["Un array de subs ? Enfin un immeuble à logements qui respecte mes besoins.", "A subwoofer array? Finally, an apartment building designed around my needs."],
    ["Le grave est tendu ? Donne-lui un morceau de brie, ça détend.", "The bass sounds tense? Give it some brie. That should help it relax."],
    ["Tu cherches moins de résonance. Moi, je cherche plus de raisin avec mon fromage.", "You're looking for less resonance. I'm looking for more raisins with my cheese."],
    ["J'aime le vinyle. Surtout quand la pochette sert de nappe à fromage.", "I love vinyl. Especially when the sleeve doubles as a cheese placemat."],
    ["Ton système est sans fil ? Bon, je vais devoir manger autre chose.", "Your system is wireless? Fine. I'll have to eat something else."],
    ["Le Bluetooth, c'est une dent bleue ? La mienne est verte et préfère les câbles.", "Bluetooth means a blue tooth? Mine is green and prefers cables."],
    ["J'ai installé des pointes sous mon fromage. Le goût est beaucoup plus découplé.", "I put isolation spikes under my cheese. The flavor is much better decoupled."],
    ["Ton DAC a 32 bits. Mon fromage a déjà 32 petites bouchées en moins.", "Your DAC has 32 bits. My cheese already has 32 little bites missing."],
    ["Un grave sec, c'est bien. Un fromage sec, c'est beaucoup moins drôle.", "Dry bass is good. Dry cheese is much less amusing."],
    ["Je suis venue pour les basses. Je reste pour les miettes sous ton fauteuil.", "I came for the bass. I'm staying for the crumbs under your chair."],
    ["Ton micro mesure en dB. Moi, je mesure en doubles bouchées.", "Your microphone measures in dB. I measure in double bites."],
    ["J'ai corrigé un pic à 50 Hz. Il reste seulement un pic à fromage.", "I fixed a peak at 50 Hz. Now all that's left is a cheese pick."],
    ["Le délai est bien réglé : le fromage arrive exactement après mon premier couinement.", "The delay is perfect: cheese arrives right after my first squeak."],
    ["Si tu verrouilles le sub, laisse au moins une clé sous le tapis.", "If you lock the subwoofer, at least leave a key under the rug."],
    ["Tu peux tourner la pièce. Moi, je fais surtout tourner le plateau de fromages.", "You can rotate the room. I mainly rotate the cheese platter."],
    ["Ta pièce est en L ? Parfait : L comme livraison de fromage.", "Your room is L-shaped? Perfect. L stands for lunch delivery."],
    ["Le toit est incliné. Mon fromage roule tout seul : enfin de l'automatisation utile.", "The roof slopes. My cheese rolls by itself: finally, useful automation."],
    ["J'ai essayé la vue Plafond. Il n'y avait même pas de fromage suspendu.", "I tried the Ceiling view. Not a single hanging piece of cheese."],
    ["La vue Plancher est ma préférée. C'est là que tombent les bonnes choses.", "Floor view is my favorite. That's where the good stuff lands."],
    ["Ton caisson fait 500 mm. Je demande une entrée de service de 30 mm.", "Your enclosure is 500 mm wide. I'm requesting a 30 mm service entrance."],
    ["Tu mesures en pouces ? Moi, en petites pattes. C'est plus précis pour courir.", "You measure in inches? I use little paws. More accurate for running."],
    ["J'ai essayé le passe-haut. Trop haut : je n'atteins plus le fromage.", "I tried the high-pass. Too high. I can't reach the cheese anymore."],
    ["Tu coupes à 80 Hz. Moi, je coupe le cheddar à 80 grammes.", "You cross over at 80 Hz. I cut the cheddar at 80 grams."],
    ["Le sub est hors phase avec moi : il pousse l'air quand je renifle.", "The sub is out of phase with me: it pushes air when I'm sniffing."],
    ["Un creux acoustique n'est pas vide. Il est plein de mes espoirs de fromage.", "An acoustic null isn't empty. It's full of my hopes for cheese."],
    ["Je te promets zéro souffle. Pour le couinement, il faut négocier.", "I promise zero hiss. The squeaking is negotiable."],
    ["Ton bruit rose est joli. Tu aurais du bruit au fromage ?", "Your pink noise is lovely. Do you have cheese noise?"],
    ["Le bruit blanc m'endort. Le papier du fromage me réveille instantanément.", "White noise puts me to sleep. Cheese wrapping wakes me up instantly."],
    ["Mon caisson préféré est le caisson-croûte.", "My favorite sub? The cheese-filled sandwich kind."],
    ["La membrane bouge beaucoup. Elle pourrait m'éventer pendant que je mange.", "That cone moves a lot. It could fan me while I eat."],
    ["Je voulais un son plus ouvert. J'ai entrouvert le frigo.", "I wanted a more open sound. So I opened the fridge."],
    ["Un son chaleureux, oui. Mais garde le fromage au frais.", "Warm sound is great. Just keep the cheese cool."],
    ["J'ai goûté trois câbles. Conclusion : le plus cher fait surtout mal au portefeuille.", "I tasted three cables. Conclusion: the priciest one mostly hurts the wallet."],
    ["Le meilleur test en double aveugle ? Trouver le fromage dans le noir, les yeux fermés.", "The best double-blind test? Finding cheese in the dark with your eyes closed."],
    ["J'ai une scène sonore immense : du sofa jusqu'au frigo.", "My soundstage is enormous: from the sofa all the way to the fridge."],
    ["Tes enceintes disparaissent à l'écoute. Moi, je disparais quand tu ranges le fromage.", "Your speakers disappear when you listen. I disappear when you put the cheese away."],
    ["Tu as trouvé l'image stéréo ? Moi, j'ai trouvé l'image du fromage sur l'emballage.", "Did you find the stereo image? I found the cheese picture on the wrapper."],
    ["Le centre fantôme m'inquiète. Il a mangé mon fromage sans laisser de traces.", "The phantom center worries me. It ate my cheese without leaving a trace."],
    ["Le DSP corrige la pièce. Il peut aussi corriger le manque de collations ?", "DSP corrects the room. Can it also correct the shortage of snacks?"],
    ["Ton PEQ a trois filtres. Mon menu a trois fromages. On est compatibles.", "Your PEQ has three filters. My menu has three cheeses. We're compatible."],
    ["J'ai mis mon fromage sur une dalle de granit. Les bouchées sont plus stables.", "I put my cheese on a granite slab. The bites are more stable now."],
    ["Je ne mange pas tes panneaux acoustiques. Je teste leur résistance aux petites dents.", "I'm not eating your acoustic panels. I'm testing their resistance to tiny teeth."],
    ["Un bass trap ? Avec un nom pareil, tu comprends ma méfiance.", "A bass trap? With a name like that, you understand my suspicion."],
    ["Je préfère les pièges à basses aux pièges à souris. Question de survie musicale.", "I prefer bass traps to mouse traps. It's a matter of musical survival."],
    ["Ton audiogramme est bon. Mon fromagogramme indique encore un manque de brie.", "Your audiogram is fine. My cheese-o-gram still shows a brie deficiency."],
    ["Je suis une souris de studio. Mes couinements sont enregistrés en une seule prise.", "I'm a studio mouse. My squeaks are recorded in a single take."],
    ["Tu veux une écoute analytique ? Je peux compter chaque miette pendant le concert.", "Want analytical listening? I can count every crumb during the concert."],
    ["Ton système est musical. Mon estomac joue surtout avant les repas.", "Your system is musical. My stomach mainly performs before meals."],
    ["Le silence entre les notes est superbe. Celui entre deux fromages, beaucoup moins.", "The silence between notes is beautiful. Between two cheeses, not so much."],
    ["Tu as baissé le gain. J'espère que tu n'as pas baissé ma ration.", "You lowered the gain. I hope you didn't lower my ration."],
    ["Je demande un réglage indépendant : volume du sub et volume de fromage.", "I need independent controls: subwoofer volume and cheese volume."],
    ["Ce câble a une gaine tressée. Enfin un spaghetti avec de la texture.", "This cable has a braided jacket. Finally, spaghetti with some texture."],
    ["Tes câbles sont en cuivre pur. Mon fromage est au lait entier : chacun sa haute fidélité.", "Your cables are pure copper. My cheese is whole milk: we each have our own idea of high fidelity."],
    ["Le grave remplit la pièce. Je peux remplir le garde-manger à la place ?", "The bass fills the room. Can I fill the pantry instead?"],
    ["J'ai optimisé ma position d'écoute : les oreilles vers la musique, le nez vers le fromage.", "I optimized my listening position: ears toward the music, nose toward the cheese."],
    ["Un seul micro pour toute la pièce ? Je propose aussi un seul fromage, mais très gros.", "One microphone for the whole room? I also propose one cheese, but a very large one."],
    ["Ton sub est en mode clos. Mon buffet est en mode ouvert.", "Your sub is in sealed mode. My buffet is in open mode."],
    ["Le facteur d'amortissement est élevé. Celui de ma faim est presque nul.", "Your damping factor is high. The damping factor of my hunger is nearly zero."],
    ["J'ai fait une mesure en champ proche : mon museau était presque dans le brie.", "I took a near-field measurement: my nose was almost inside the brie."],
    ["Je file à gauche ou à droite ? Ça dépend du canal qui mène à la cuisine.", "Should I run left or right? Whichever channel leads to the kitchen."],
    ["Moi, je n'entends pas de différence entre tes câbles. Mais les plus chers ont un délicieux goût de portefeuille.", "I can't hear a difference between your cables. But the expensive ones taste deliciously of wallet."],
    ["Tu trouves le son meilleur depuis que tu connais le prix ? Essaie d'écouter la facture en stéréo.", "Does it sound better now that you know the price? Try listening to the invoice in stereo."],
    ["J'ai caché les étiquettes de prix. Curieusement, tes oreilles demandent maintenant un indice.", "I hid the price tags. Funny how your ears suddenly want a hint."],
    ["Ton câble promet des silences plus noirs. Le mien promet seulement de ne pas traverser le piège.", "Your cable promises blacker silence. Mine only promises not to lead through a mousetrap."],
    ["Un support audiophile pour câble ? Enfin un pont de luxe pour mes promenades nocturnes.", "An audiophile cable riser? Finally, a luxury bridge for my midnight strolls."],
    ["Tu as changé le câble USB et découvert un nouveau violoniste ? Vérifie quand même la liste des musiciens.", "Changed the USB cable and discovered another violinist? Better check the orchestra roster."],
    ["Je propose un bouton Plus cher. Il ne change pas le signal, mais tu peux fermer les yeux avec conviction.", "I propose a More Expensive button. It doesn't change the signal, but you can close your eyes with conviction."],
    ["Ton système est transparent ? Parfait, je pourrai voir le fromage à travers les enceintes.", "Your system is transparent? Great, I'll be able to see the cheese through the speakers."],
    ["Tu as remplacé les fusibles pour élargir la scène sonore. Moi, j'aurais commencé par déplacer le fauteuil.", "You replaced the fuses to widen the soundstage. I'd have started by moving the chair."],
    ["J'ai essayé le test à l'aveugle. Sans voir la marque, mon museau reconnaît toujours très bien le cheddar.", "I tried a blind test. Without seeing the brand, my nose still identifies cheddar perfectly."],
    ["Tes câbles ont un sens de branchement. Mes oreilles, elles, aimeraient surtout connaître le chemin du frigo.", "Your cables have a preferred direction. My ears would rather know the direction of the fridge."],
    ["Tu écoutes encore de la musique, ou tu surveilles si la cymbale justifie le financement ?", "Are you still enjoying the music, or checking whether the cymbal justifies the financing?"],
    ["Tu parles d'un voile qui se lève. C'est peut-être simplement la poussière que tu as enlevée en changeant l'ampli.", "You say a veil has lifted. Maybe it's the dust you removed while changing the amplifier."],
    ["J'ai mis une étiquette Édition référence sur mon fromage. Son bouquet vient de gagner trois adjectifs.", "I labeled my cheese Reference Edition. Its aroma just gained three adjectives."],
    ["Un grave plus rapide ? J'espère qu'il ne dépassera pas le fromage avant mon arrivée.", "Faster bass? I hope it doesn't reach the cheese before I do."],
    ["Ton vendeur entend une différence à chaque étage de prix. Ses oreilles ont un excellent sens des affaires.", "Your dealer hears a difference at every price level. Those ears have excellent business sense."],
    ["Tu as acheté des pointes pour découpler les enceintes. Moi, je cherche encore les chaussons pour traverser le salon.", "You bought spikes to isolate the speakers. I'm still looking for slippers to cross the room."],
    ["Tu dis que le nouveau câble ajoute de l'air. Ouvre la fenêtre : on pourra comparer les deux options.", "You say the new cable adds air. Open the window and we can compare the options."],
    ["La meilleure amélioration de mon système ? J'ai arrêté de lire les forums pendant le refrain.", "My best system upgrade? I stopped reading forums during the chorus."],
    ["Si le plaisir d'écoute suivait toujours le prix, mon frigo serait une salle de concert hors de prix.", "If listening pleasure always followed the price, my fridge would be a very expensive concert hall."]
  ];
  const host = document.getElementById('audio-mouse'), actor = document.getElementById('mouse-actor'), track = document.getElementById('mouse-track');
  const button = document.getElementById('mouse-button'), bubble = document.getElementById('mouse-joke');
  let timer = null, order = [], current = null, last = -1, returnFocus = null;
  const historyKey = 'subwoofer-room.mouse.v1', storageStatus = document.getElementById('mouse-storage-status');
  let historyError = '';
  function showHistoryError(error) {
    historyError = error.message;
    storageStatus.hidden = false;
    storageStatus.textContent = (english() ? 'Mouse history unavailable; jokes may repeat after a refresh: ' : 'Historique de la souris indisponible ; des blagues peuvent se répéter après rafraîchissement : ') + historyError;
  }
  function restoreHistory() {
    try {
      const text = localStorage.getItem(historyKey);
      if (text === null) return;
      const saved = JSON.parse(text);
      if (!saved || saved.version !== 1 || !Number.isInteger(saved.size) || saved.size < 1 || saved.size > jokes.length
        || !Number.isInteger(saved.last) || saved.last < -1 || saved.last >= saved.size || !Array.isArray(saved.order)
        || saved.order.some(i => !Number.isInteger(i) || i < 0 || i >= saved.size || i === saved.last)
        || new Set(saved.order).size !== saved.order.length) throw new Error('Invalid mouse history.');
      last = saved.last; order = saved.order;
      if (saved.size < jokes.length) {
        order.push(...Array.from({ length: jokes.length - saved.size }, (_, i) => saved.size + i));
        shuffle();
      }
    } catch (error) { showHistoryError(error); }
  }
  function saveHistory() {
    try {
      localStorage.setItem(historyKey, JSON.stringify({ version: 1, size: jokes.length, order, last }));
      historyError = ''; storageStatus.hidden = true;
    } catch (error) { showHistoryError(error); }
  }
  function shuffle() {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.length > 1 && order[order.length - 1] === last) [order[0], order[order.length - 1]] = [order[order.length - 1], order[0]];
  }
  const available = () => !document.hidden && !document.querySelector('dialog[open]');
  const english = () => document.documentElement.lang === 'en';
  function arm(callback, delay) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; callback(); }, delay);
  }
  function restoreFocus() {
    if (document.activeElement !== button) return;
    button.blur();
    if (returnFocus && returnFocus.isConnected && returnFocus.getClientRects().length && !returnFocus.disabled) returnFocus.focus({ preventScroll: true });
  }
  function hide() {
    clearTimeout(timer); timer = null;
    restoreFocus();
    host.hidden = true; host.dataset.phase = 'waiting';
    bubble.hidden = true; button.tabIndex = -1; button.removeAttribute('aria-describedby');
  }
  function schedule() {
    hide();
    if (available()) arm(appear, 45000 + Math.random() * 45000);
  }
  function positionBubble() {
    const r = actor.getBoundingClientRect(), margin = 8, width = Math.min(340, Math.max(1, innerWidth - margin * 2));
    const left = Math.max(margin, Math.min(innerWidth - width - margin, r.left + r.width / 2 - width / 2));
    bubble.style.width = width + 'px'; bubble.style.left = left - r.left + 'px';
    bubble.style.setProperty('--tail-x', r.left + r.width / 2 - left + 'px');
    bubble.style.maxHeight = Math.max(1, innerHeight - margin * 2) + 'px';
    bubble.style.overflowY = bubble.scrollHeight > innerHeight - margin * 2 ? 'auto' : 'visible';
    const height = bubble.getBoundingClientRect().height;
    const above = r.top - height - 15 >= margin;
    const top = above ? r.top - height - 15 : Math.min(innerHeight - margin - height, r.bottom + 15);
    bubble.style.top = Math.max(margin, top) - r.top + 'px';
    bubble.dataset.side = above ? 'above' : 'below';
  }
  const mouseWidth = 24, mouseHeight = 56 / 3, margin = 4;
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  function findHideout() {
    const exclusions = Array.from(document.querySelectorAll('.canvas-wrap, .mic-response canvas'), el => el.getBoundingClientRect());
    const choices = [];
    document.querySelectorAll('.scene-card, .unit-toggle, .ambient-box, .sub-height-control, .viewer-tools button, .configurator button, .header-tools button').forEach(element => {
      const rect = element.getBoundingClientRect();
      const minY = Math.max(margin, rect.top + 2), maxY = Math.min(innerHeight - margin - mouseHeight, rect.bottom - mouseHeight - 2);
      if (rect.width < mouseWidth + 4 || maxY < minY) return;
      const y = minY + Math.random() * (maxY - minY);
      for (const right of [true, false]) {
        const edge = right ? rect.left : rect.right;
        const available = right ? edge - mouseWidth - margin : innerWidth - margin - mouseWidth - edge;
        if (available < 16) continue;
        const distance = 16 + Math.random() * (Math.min(64, available) - 16);
        const x = right ? edge - mouseWidth - distance : edge + distance;
        const endX = right ? edge + 1 : edge - mouseWidth - 1;
        if (endX < margin || endX + mouseWidth > innerWidth - margin) continue;
        const route = { left: Math.min(x, endX), right: Math.max(x, endX) + mouseWidth, top: y, bottom: y + mouseHeight };
        if (exclusions.some(exclusion => overlaps(route, exclusion))) continue;
        const points = [[endX + 2, y + 2], [endX + mouseWidth - 2, y + 2], [endX + 2, y + mouseHeight - 2], [endX + mouseWidth - 2, y + mouseHeight - 2]];
        if (!points.every(([px, py]) => element.contains(document.elementFromPoint(px, py)))) continue;
        choices.push({ x, y, edge, endX, right });
      }
    });
    return choices.length ? choices[Math.floor(Math.random() * choices.length)] : null;
  }
  function leave() {
    if (host.hidden || host.dataset.phase === 'fleeing') return;
    bubble.hidden = true; button.setAttribute('aria-disabled', 'true');
    restoreFocus();
    host.dataset.phase = 'fleeing';
    arm(schedule, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650);
  }
  function appear() {
    if (!available()) { schedule(); return; }
    const spot = findHideout();
    if (!spot) { schedule(); return; }
    actor.style.left = spot.x + 'px'; actor.style.top = spot.y + 'px';
    actor.style.setProperty('--facing', spot.right ? 1 : -1);
    track.style.left = (spot.right ? 0 : spot.edge - spot.x) + 'px';
    track.style.width = (spot.right ? spot.edge - spot.x : spot.x + mouseWidth - spot.edge) + 'px';
    button.style.left = (spot.right ? 0 : spot.x - spot.edge) + 'px';
    button.style.setProperty('--escape-x', spot.endX - spot.x + 'px');
    host.dataset.phase = 'peeking'; host.hidden = false;
    button.tabIndex = 0; button.setAttribute('aria-disabled', 'false');
    arm(leave, 3000 + Math.random() * 2000);
  }
  function sayJoke() {
    const phrase = current[english() ? 1 : 0];
    bubble.hidden = false; bubble.textContent = phrase;
    positionBubble();
    arm(leave, Math.max(4000, 2000 + phrase.trim().split(/\s+/u).length * 350));
  }
  function translate() {
    button.setAttribute('aria-label', english() ? 'Catch the little green mouse!' : 'Attrape la petite souris verte !');
    if (host.dataset.phase === 'speaking') sayJoke();
    if (historyError) showHistoryError({ message: historyError });
  }
  button.addEventListener('click', () => {
    if (host.dataset.phase !== 'peeking') return;
    if (!order.length) {
      order = jokes.map((_, i) => i);
      shuffle();
    }
    last = order.pop(); current = jokes[last];
    saveHistory();
    host.dataset.phase = 'speaking'; button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-describedby', bubble.id); sayJoke();
  });
  button.addEventListener('focus', event => { returnFocus = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null; });
  button.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); leave(); }
  });
  button.addEventListener('pointerdown', event => event.stopPropagation());
  document.addEventListener('languagechange', translate);
  document.addEventListener('visibilitychange', schedule);
  const dialogs = new MutationObserver(() => {
    if (!available()) hide();
    else if (host.dataset.phase === 'waiting' && timer === null) schedule();
  });
  document.querySelectorAll('dialog').forEach(dialog => dialogs.observe(dialog, { attributes: true, attributeFilter: ['open'] }));
  window.addEventListener('resize', () => { if (!host.hidden) schedule(); });
  window.addEventListener('scroll', event => { if (!host.hidden && event.target !== bubble) schedule(); }, true);
  restoreHistory(); translate(); schedule();
})();
