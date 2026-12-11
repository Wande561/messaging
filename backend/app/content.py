"""Curated, South Africa-focused content for Engage Discover and the dashboard.

The content is deliberately static for this first release: it gives the product a
rich, trustworthy starting point without pretending to be a live listings
database. Saved items and personal finance data are stored per user in the
database.
"""

from __future__ import annotations

from datetime import date

DISCOVERY_CATEGORIES: list[dict[str, str]] = [
    {
        "id": "places",
        "label": "Places",
        "blurb": "Big landscapes, quiet corners and places that stay with you.",
    },
    {
        "id": "events",
        "label": "Events",
        "blurb": "What is worth leaving the house for around South Africa.",
    },
    {
        "id": "food",
        "label": "Food",
        "blurb": "New tables, small kitchens and very good ideas.",
    },
    {
        "id": "weekend",
        "label": "Weekends",
        "blurb": "Easy escapes, slow Sundays and things to do close to home.",
    },
    {
        "id": "gems",
        "label": "Hidden gems",
        "blurb": "The places locals keep a little close to their chest.",
    },
    {
        "id": "websites",
        "label": "Websites",
        "blurb": "Good corners of the internet, made or shaped in South Africa.",
    },
    {
        "id": "businesses",
        "label": "Businesses",
        "blurb": "Independent makers, shops and studios worth knowing.",
    },
    {
        "id": "resources",
        "label": "Learn",
        "blurb": "Free courses, reading and resources for the next chapter.",
    },
]

DISCOVERY_ITEMS: list[dict] = [
    {
        "id": "orlando-towers",
        "category": "places",
        "title": "Orlando Towers",
        "subtitle": "Soweto, Gauteng",
        "city": "Soweto",
        "province": "Gauteng",
        "summary": "Soweto's colourful landmark and former power station cooling towers.",
        "description": "The painted cooling towers are a distinctive landmark in Orlando, Soweto.",
        "emoji": "🏙️",
        "tags": ["Landmark", "Art"],
        "url": None,
        "price": None,
        "date": None,
        "featured": False,
    },
    {
        "id": "table-mountain",
        "category": "places",
        "title": "Table Mountain",
        "subtitle": "Cape Town, Western Cape",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "The city's moody, impossible backdrop, best seen slowly and on foot.",
        "description": (
            "Ride the cableway for the postcard view, or take the Platteklip Gorge "
            "route if you want to earn it. Go early: the mountain makes its own "
            "weather, and the quiet hour before the crowds is the whole point."
        ),
        "emoji": "⛰️",
        "tags": ["Hiking", "Views", "Iconic"],
        "url": "https://www.tablemountain.net",
        "price": "Cableway from R420",
        "date": None,
        "featured": True,
    },
    {
        "id": "drakensberg-amphitheatre",
        "category": "places",
        "title": "The Amphitheatre",
        "subtitle": "Drakensberg, KwaZulu-Natal",
        "city": "Bergville",
        "province": "KwaZulu-Natal",
        "summary": "A wall of mountain that makes every other view feel a little smaller.",
        "description": (
            "The Royal Natal National Park side gives you the classic Amphitheatre "
            "walk and the Tugela Falls chain ladders. Stay for a night: the stars "
            "over the berg are the second attraction."
        ),
        "emoji": "🏞️",
        "tags": ["Mountains", "Hiking", "Stars"],
        "url": "https://www.sanparks.org/parks/ukahlamba-drakensberg",
        "price": "Park fee from R60",
        "date": None,
        "featured": False,
    },
    {
        "id": "tsitsikamma-forest",
        "category": "places",
        "title": "Tsitsikamma Forest",
        "subtitle": "Garden Route, Eastern Cape",
        "city": "Storms River",
        "province": "Eastern Cape",
        "summary": "Old forest, cold rivers and the sound of the sea somewhere below.",
        "description": (
            "Walk the Mouth Trail, cross the suspension bridge and then find a "
            "quiet stretch of forest trail away from the car park. The Storms River "
            "Mouth is the obvious stop; the forest is the reason to stay longer."
        ),
        "emoji": "🌿",
        "tags": ["Forest", "Garden Route", "Walks"],
        "url": "https://www.sanparks.org/parks/garden-route",
        "price": "Park fee from R70",
        "date": None,
        "featured": False,
    },
    {
        "id": "first-thursdays-cape-town",
        "category": "events",
        "title": "First Thursdays",
        "subtitle": "Cape Town city centre",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "Galleries, small bars and the city at its most walkable.",
        "description": (
            "On the first Thursday of every month, galleries around Bree, Loop and "
            "Church Street stay open late. Start on Bree, wander without a plan, "
            "and end somewhere with a courtyard."
        ),
        "emoji": "🎨",
        "tags": ["Art", "Night out", "Free"],
        "url": "https://firstthursdays.co.za",
        "price": "Free",
        "date": "2026-12-03",
        "featured": True,
    },
    {
        "id": "neighbourgoods-market",
        "category": "events",
        "title": "Neighbourgoods Market",
        "subtitle": "Braamfontein, Johannesburg",
        "city": "Johannesburg",
        "province": "Gauteng",
        "summary": "Saturday morning in Joburg, with good coffee and too much food.",
        "description": (
            "The old warehouse on Juta Street turns into a weekend gathering of "
            "bakers, growers and makers. Go hungry, arrive early, and leave time "
            "for the bookshops and galleries nearby."
        ),
        "emoji": "🧺",
        "tags": ["Market", "Saturday", "Food"],
        "url": "https://www.neighbourgoodsmarket.co.za",
        "price": "Free entry",
        "date": "2026-12-05",
        "featured": False,
    },
    {
        "id": "kknk-oudtshoorn",
        "category": "events",
        "title": "KKNK",
        "subtitle": "Oudtshoorn, Western Cape",
        "city": "Oudtshoorn",
        "province": "Western Cape",
        "summary": "One of the country's great small-town arts festivals.",
        "description": (
            "The Klein Karoo Nasionale Kunstefees fills Oudtshoorn with theatre, "
            "music, comedy and conversations. Book accommodation early and leave "
            "room for the drive through the Swartberg."
        ),
        "emoji": "🎭",
        "tags": ["Festival", "Theatre", "Karoo"],
        "url": "https://www.kknk.co.za",
        "price": "Tickets vary",
        "date": "2027-03-26",
        "featured": False,
    },
    {
        "id": "wolfgat",
        "category": "food",
        "title": "Wolfgat",
        "subtitle": "Paternoster, Western Cape",
        "city": "Paternoster",
        "province": "Western Cape",
        "summary": "A tiny coastal restaurant that tastes like the West Coast.",
        "description": (
            "A set menu built around the strandveld, the sea and the people who "
            "grow and catch nearby. It is small, personal and worth planning a "
            "whole weekend around."
        ),
        "emoji": "🐟",
        "tags": ["Tasting menu", "Coastal", "Book ahead"],
        "url": "https://wolfgat.co.za",
        "price": "From R1 950pp",
        "date": None,
        "featured": True,
    },
    {
        "id": "fyn-restaurant",
        "category": "food",
        "title": "FYN",
        "subtitle": "Cape Town CBD",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "Contemporary South African cooking, with the city underneath you.",
        "description": (
            "A refined, deeply local menu in a room that feels like a secret "
            "dining room above the city. Ask questions, take your time, and book "
            "the counter if you can."
        ),
        "emoji": "🍣",
        "tags": ["Fine dining", "Local", "CBD"],
        "url": "https://fynrestaurant.com",
        "price": "Tasting menu from R1 450pp",
        "date": None,
        "featured": False,
    },
    {
        "id": "konka-soweto",
        "category": "food",
        "title": "Konka",
        "subtitle": "Soweto, Johannesburg",
        "city": "Soweto",
        "province": "Gauteng",
        "summary": "Big flavours, good music and a proper Soweto night out.",
        "description": (
            "Come for the food, stay for the energy. The menu is generous and "
            "unapologetically local; the room turns into something else later in "
            "the evening."
        ),
        "emoji": "🔥",
        "tags": ["Soweto", "Music", "Sharing"],
        "url": "https://konka.co.za",
        "price": "Mains from R140",
        "date": None,
        "featured": False,
    },
    {
        "id": "franschhoek-wine-tram",
        "category": "weekend",
        "title": "Franschhoek Wine Tram",
        "subtitle": "Franschhoek, Western Cape",
        "city": "Franschhoek",
        "province": "Western Cape",
        "summary": "A slow, wine-coloured way to spend a Saturday.",
        "description": (
            "Pick a line, hop on and off between estates, and let someone else do "
            "the driving. The blue and purple lines are a good first introduction; "
            "book the first tram of the day for the quietest vineyards."
        ),
        "emoji": "🚋",
        "tags": ["Wine", "Day trip", "Slow"],
        "url": "https://winetram.co.za",
        "price": "From R320pp",
        "date": "2026-12-06",
        "featured": True,
    },
    {
        "id": "muizenberg-surf",
        "category": "weekend",
        "title": "A Muizenberg morning",
        "subtitle": "Muizenberg, Western Cape",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "Warm water, soft waves and the best excuse to do nothing after.",
        "description": (
            "Rent a board, take a beginner lesson, then walk the beachfront for "
            "coffee. The water is kinder here than almost anywhere else on the "
            "peninsula, which makes it a good place to start."
        ),
        "emoji": "🏄",
        "tags": ["Surf", "Beach", "Beginner"],
        "url": "https://www.capetown.travel/things-to-do/muizenberg",
        "price": "Lessons from R450",
        "date": "2026-12-12",
        "featured": False,
    },
    {
        "id": "cradle-of-humankind",
        "category": "weekend",
        "title": "Cradle of Humankind",
        "subtitle": "Sterkfontein, Gauteng",
        "city": "Krugersdorp",
        "province": "Gauteng",
        "summary": "A weekend trip that quietly rearranges how you think about time.",
        "description": (
            "The Maropeng visitor centre and the Sterkfontein Caves make a "
            "surprisingly good day out. Go early, take the guided cave tour, and "
            "stop somewhere on the way home for lunch."
        ),
        "emoji": "🦴",
        "tags": ["History", "Family", "Day trip"],
        "url": "https://www.maropeng.co.za",
        "price": "From R120",
        "date": "2026-12-20",
        "featured": False,
    },
    {
        "id": "nieu-bethesda-owl-house",
        "category": "gems",
        "title": "The Owl House",
        "subtitle": "Nieu-Bethesda, Eastern Cape",
        "city": "Nieu-Bethesda",
        "province": "Eastern Cape",
        "summary": "A strange, beautiful house in a town that feels outside of time.",
        "description": (
            "Helen Martins' concrete owls, camels and figures fill the yard and "
            "the house she made with light and glass. Stay overnight in the village "
            "if you can; the drive in is part of the experience."
        ),
        "emoji": "🦉",
        "tags": ["Art", "Karoo", "Offbeat"],
        "url": "https://www.owlhouse.co.za",
        "price": "Entry from R40",
        "date": None,
        "featured": True,
    },
    {
        "id": "bourkes-luck-potholes",
        "category": "gems",
        "title": "Bourke's Luck Potholes",
        "subtitle": "Blyde River Canyon, Mpumalanga",
        "city": "Graskop",
        "province": "Mpumalanga",
        "summary": "Water, stone and a landscape that feels engineered by someone else.",
        "description": (
            "The Blyde River has spent a long time carving these pools and "
            "channels. Combine it with the canyon viewpoints and God's Window for "
            "a full day on the Panorama Route."
        ),
        "emoji": "🪨",
        "tags": ["Geology", "Panorama Route", "Views"],
        "url": "https://www.mpumalanga.com/see-do/attractions",
        "price": "From R70",
        "date": None,
        "featured": False,
    },
    {
        "id": "wild-coast",
        "category": "gems",
        "title": "The Wild Coast",
        "subtitle": "Eastern Cape",
        "city": "Port St Johns",
        "province": "Eastern Cape",
        "summary": "Green hills, empty beaches and a slower kind of holiday.",
        "description": (
            "The Wild Coast is less a destination than a rhythm. Base yourself "
            "somewhere small, walk between bays, and do not over-plan the days. "
            "The drive alone is worth it."
        ),
        "emoji": "🌊",
        "tags": ["Coast", "Remote", "Hiking"],
        "url": "https://www.easterncapesa.co.za",
        "price": "Varies",
        "date": None,
        "featured": False,
    },
    {
        "id": "sahistory",
        "category": "websites",
        "title": "South African History Online",
        "subtitle": "sahistory.org.za",
        "city": "Online",
        "province": "South Africa",
        "summary": "A deep, free archive of the people and moments that shaped us.",
        "description": (
            "Good for school projects and better for curiosity. Start with a "
            "person or a place you think you know, then follow the links."
        ),
        "emoji": "📚",
        "tags": ["History", "Archive", "Free"],
        "url": "https://www.sahistory.org.za",
        "price": "Free",
        "date": None,
        "featured": False,
    },
    {
        "id": "ten-and-five",
        "category": "websites",
        "title": "10and5",
        "subtitle": "10and5.com",
        "city": "Online",
        "province": "South Africa",
        "summary": "A window into South African creative work, people and places.",
        "description": (
            "Design, photography, music and the spaces in between. A good place "
            "to find someone new to follow or a reason to leave the house."
        ),
        "emoji": "🖼️",
        "tags": ["Design", "Culture", "Creative"],
        "url": "https://10and5.com",
        "price": "Free",
        "date": None,
        "featured": True,
    },
    {
        "id": "fundza",
        "category": "websites",
        "title": "Fundza Literacy Trust",
        "subtitle": "fundza.co.za",
        "city": "Online",
        "province": "South Africa",
        "summary": "Stories, reading and writing for young South Africans.",
        "description": (
            "Free stories and writing opportunities, with a strong focus on "
            "voices that are not always published elsewhere. Read something, then "
            "send something in."
        ),
        "emoji": "✍️",
        "tags": ["Reading", "Writing", "Youth"],
        "url": "https://fundza.co.za",
        "price": "Free",
        "date": None,
        "featured": False,
    },
    {
        "id": "wola-nani",
        "category": "businesses",
        "title": "Wola Nani",
        "subtitle": "Cape Town, Western Cape",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "Handmade paper and craft with a social purpose behind it.",
        "description": (
            "A craft studio and social enterprise making paper, cards and gifts. "
            "The kind of shop where the story is as considered as the object."
        ),
        "emoji": "🧶",
        "tags": ["Craft", "Social impact", "Gifts"],
        "url": "https://wolanani.co.za",
        "price": "From R60",
        "date": None,
        "featured": False,
    },
    {
        "id": "mungo",
        "category": "businesses",
        "title": "Mungo",
        "subtitle": "Plettenberg Bay, Western Cape",
        "city": "Plettenberg Bay",
        "province": "Western Cape",
        "summary": "Woven textiles made slowly, on old looms, to last.",
        "description": (
            "Mungo's mill shop is a good stop on the Garden Route. Linen, wool and "
            "cotton woven in small runs, with the machines and the people visible "
            "behind the shop."
        ),
        "emoji": "🧵",
        "tags": ["Textiles", "Craft", "Garden Route"],
        "url": "https://mungo.co.za",
        "price": "From R350",
        "date": None,
        "featured": False,
    },
    {
        "id": "kalk-bay-books",
        "category": "businesses",
        "title": "Kalk Bay Books",
        "subtitle": "Kalk Bay, Cape Town",
        "city": "Cape Town",
        "province": "Western Cape",
        "summary": "A small bookshop with a very good eye and a view of the harbour.",
        "description": (
            "Part bookshop, part excuse to spend an afternoon in Kalk Bay. Browse "
            "slowly, then walk down to the harbour for fish and chips."
        ),
        "emoji": "📖",
        "tags": ["Books", "Independent", "Kalk Bay"],
        "url": "https://kalkbaybooks.co.za",
        "price": "Free to browse",
        "date": None,
        "featured": True,
    },
    {
        "id": "siyavula",
        "category": "resources",
        "title": "Siyavula",
        "subtitle": "Maths and science, free",
        "city": "Online",
        "province": "South Africa",
        "summary": "Textbooks and practice for maths and science, aligned to the local curriculum.",
        "description": (
            "Free, well-made maths and science resources for learners and "
            "teachers. Start with a topic you find difficult, not the beginning."
        ),
        "emoji": "🧮",
        "tags": ["Maths", "Science", "School"],
        "url": "https://www.siyavula.com",
        "price": "Free",
        "date": None,
        "featured": False,
    },
    {
        "id": "wethinkcode",
        "category": "resources",
        "title": "WeThinkCode_",
        "subtitle": "Software engineering, Johannesburg & Cape Town",
        "city": "Johannesburg",
        "province": "Gauteng",
        "summary": "A tuition-free route into software engineering for young South Africans.",
        "description": (
            "A peer-to-peer, project-based programme with campuses in Johannesburg "
            "and Cape Town. Applications open in cycles; the first step is an "
            "online bootcamp."
        ),
        "emoji": "💻",
        "tags": ["Coding", "Tuition-free", "Tech"],
        "url": "https://www.wethinkcode.co.za",
        "price": "Tuition-free",
        "date": None,
        "featured": True,
    },
    {
        "id": "explore-ai",
        "category": "resources",
        "title": "ExploreAI Academy",
        "subtitle": "Data science and AI",
        "city": "Online",
        "province": "South Africa",
        "summary": "A practical way into data science, with strong local roots.",
        "description": (
            "Online programmes in data science, data engineering and AI. Good for "
            "people who want a structured path with projects rather than another "
            "video course."
        ),
        "emoji": "🤖",
        "tags": ["Data science", "AI", "Online"],
        "url": "https://explore.ai/academy",
        "price": "Varies",
        "date": None,
        "featured": False,
    },
]

DASHBOARD_SECTIONS: list[dict[str, str]] = [
    {"id": "crews", "label": "Your Crews", "description": "Your people, plans and the aux."},
    {"id": "aux", "label": "Pass the Aux", "description": "Today's song and whose turn it is."},
    {"id": "discover", "label": "Discover", "description": "Places, events and ideas around South Africa."},
    {"id": "progress", "label": "Your Progress", "description": "Budget, committed bills and subscriptions."},
    {"id": "explore", "label": "Explore", "description": "Popular places and local businesses."},
]

DEFAULT_DASHBOARD_SECTIONS = [section["id"] for section in DASHBOARD_SECTIONS]


def today_iso() -> str:
    return date.today().isoformat()


def _matches(item: dict, query: str) -> bool:
    if not query:
        return True
    haystack = " ".join(
        str(item.get(key) or "")
        for key in ("title", "subtitle", "summary", "description", "city", "province", "tags")
    ).lower()
    return query.lower() in haystack


def discovery_items(
    *,
    category: str | None = None,
    query: str = "",
    city: str | None = None,
    featured: bool | None = None,
) -> list[dict]:
    items = DISCOVERY_ITEMS
    if category and category != "all":
        items = [item for item in items if item["category"] == category]
    if city:
        items = [item for item in items if item["city"].casefold() == city.casefold()]
    if featured is not None:
        items = [item for item in items if bool(item.get("featured")) is featured]
    if query:
        items = [item for item in items if _matches(item, query)]
    return sorted(
        items,
        key=lambda item: (
            0 if item.get("featured") else 1,
            item.get("date") or "9999-12-31",
            item["title"].casefold(),
        ),
    )


def cities() -> list[str]:
    return sorted({item["city"] for item in DISCOVERY_ITEMS if item["city"] not in {"Online"}})
