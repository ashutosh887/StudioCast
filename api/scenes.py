"""Source chapters behind the demo cache. Public domain fiction, trimmed to scene length.

The first two are `capture: False`. Their renders come from `gen_renders.py`, which controls prosody
directly and can deliver a genuinely flat line. Neural TTS will not: it does not drop below the arousal
threshold on demand, so the dual-path check never disagrees and the planted flaw stops being measurable.
They stay the demo pair for that reason. Everything after them is captured from a real live run.
"""

SCENES = [
    {
        "slug": "speckled-band",
        "title": "The Speckled Band: confrontation",
        "capture": False,
        "text": (
            "Holmes, I am at my wit's end. My sister died in the night, and her last "
            "words were of a speckled band. I dare not stay in that house another evening."
        ),
    },
    {
        "slug": "red-headed-league",
        "title": "The Red-Headed League: the cellar",
        "capture": False,
        "text": (
            "It is a little off the beaten track, is it not? Mr. Merryweather was waiting for us "
            "at the corner, and we went down together into the cellar beneath the shop. Holmes "
            "tapped the flagstones and listened, and said nothing at all for a long minute. Then "
            "the lantern died, and somewhere below us a stone shifted."
        ),
    },
    {
        "slug": "dracula-arrival",
        "title": "Dracula: the castle door",
        "text": (
            "Jonathan Harker wrote in his journal that the driver had left him at the great door and "
            "gone, and that he stood alone in the dark with his bag at his feet. Then a key turned, "
            "and the door swung back. The Count said: welcome to my house, Mr. Harker. Enter freely "
            "and of your own will. Harker answered that he was grateful, and that the journey had "
            "been longer than he expected. The Count said: you must come and go as you please, but "
            "not into the rooms that are locked. Harker asked what was in those rooms. The Count said "
            "only: I have lived here a long time, and I keep the doors I keep. Behind them, far down "
            "in the courtyard, the wolves began to howl, and the Count smiled and said: listen to "
            "them. The children of the night. What music they make."
        ),
    },
    {
        "slug": "frankenstein-workshop",
        "title": "Frankenstein: the creature wakes",
        "text": (
            "Victor Frankenstein said that it was on a dreary night of November that he saw the work "
            "accomplished. The rain beat on the panes, his candle was nearly burnt out, and the dull "
            "yellow eye of the creature opened. Victor said: I had worked two years for this, and I "
            "ran from the room. The Creature spoke first from the doorway. It said: why do you turn "
            "away? Victor said: because I made you, and I cannot look at you. The Creature said: I "
            "was benevolent. My soul glowed with love and humanity. Misery made me a fiend. Make me "
            "happy and I shall again be virtuous. Victor said: begone. I will not. The Creature "
            "answered: then I will be with you on your wedding night."
        ),
    },
    {
        "slug": "pride-prejudice-proposal",
        "title": "Pride and Prejudice: the first proposal",
        "text": (
            "Mr. Darcy came into the room and said, without sitting down: in vain have I struggled. "
            "It will not do. My feelings will not be repressed. You must allow me to tell you how "
            "ardently I admire and love you. Elizabeth Bennet said that she was sensible of the "
            "honour, and that she was sorry to cause pain. Darcy said: is this all the reply I am to "
            "expect? Elizabeth said: I might ask why, with so evident a design of insulting me, you "
            "chose to tell me that you liked me against your will. Darcy said nothing for a moment. "
            "Elizabeth said: from the very beginning your manners impressed me with the fullest "
            "belief of your arrogance. Darcy took up his hat and said: you have said quite enough. I "
            "perfectly comprehend your feelings. Forgive me for having taken up your time. And the "
            "door closed, and Elizabeth sat down and cried for half an hour."
        ),
    },
    {
        "slug": "silver-blaze",
        "title": "Silver Blaze: the missing favourite",
        "capture": True,
        "text": (
            "The horse is gone, Mr. Holmes, and the trainer is dead on the moor with his head beaten in. "
            "I have telegraphed you because there is not a soul in Devonshire who can make sense of it. "
            "Is there any point to which you would wish to draw my attention? "
            "To the curious incident of the dog in the night time. "
            "The dog did nothing in the night time. "
            "That was the curious incident. A dog was kept in the stables, and yet, though someone had "
            "been in and fetched out a horse, he had not barked. Whoever came was someone the dog knew "
            "well. "
            "You mean that the thief was one of our own people. "
            "I mean that we shall find Silver Blaze alive, and that the man who took him never meant "
            "murder at all. But something happened on that moor that he did not plan, and he has been "
            "running from it ever since."
        ),
    },
    {
        "slug": "dancing-men",
        "title": "The Dancing Men: the cipher",
        "capture": True,
        "text": (
            "My wife has begged me never to ask, and I have kept my word for a year. But these figures "
            "are chalked on my own windowsill, and now she will not leave the house. "
            "Little dancing men. Children's scrawls, you would say. "
            "I would not say so at all. This is a cipher, and whoever wrote it means to be understood by "
            "one person only. Every language of that kind can be broken, given enough of it. "
            "Then break it, and tell me what it says. "
            "It says that she is to come. And the next one, chalked two nights later, says that he is "
            "prepared. Mr. Cubitt, I must ask you to take the very next train back, and I must ask you "
            "not to leave your wife alone for one hour after you arrive. "
            "You frighten me. "
            "I mean to. We are already two days behind a man who has stopped asking."
        ),
    },
    {
        "slug": "final-problem",
        "title": "The Final Problem: Reichenbach",
        "capture": True,
        "text": (
            "You have probably never heard of Professor Moriarty. He is the Napoleon of crime, Watson. "
            "He is the organiser of half that is evil and of nearly all that is undetected in this great "
            "city. "
            "And you have crossed him. "
            "I have done more than cross him. In three days the net closes, and he knows it. He came to "
            "my rooms this morning and stood exactly where you are standing. "
            "What did he say? "
            "He said that if I was clever enough to bring destruction upon him, I might rest assured "
            "that I should do as much myself. I told him that I would cheerfully accept the terms. "
            "Holmes, come away. Leave England until it is done. "
            "The fall of Reichenbach is a fearful place, Watson, and I have a feeling I shall see it "
            "before the week is out. But do not look so grave. We have had many happy days, and I would "
            "not exchange one of them."
        ),
    },
    {
        "slug": "bohemia",
        "title": "A Scandal in Bohemia: the photograph",
        "capture": True,
        "text": (
            "You will find the photograph in a recess behind a sliding panel, just above the right bell "
            "pull. She went to it the instant she believed the house to be on fire. A woman will save "
            "the one thing she cannot replace. "
            "Then we have her. "
            "We have nothing at all. Listen. "
            "My dear Mr. Sherlock Holmes. You really did it very well. You took me in completely. I had "
            "been warned against you months ago. Yet you made me reveal what you wanted to know. "
            "She has gone. "
            "She has gone, and she has left the photograph behind her, and a letter in its place, and "
            "she is married to a better man than the king she is accused of threatening. The King may "
            "keep his crown. I should very much like to keep the letter."
        ),
    },
]
