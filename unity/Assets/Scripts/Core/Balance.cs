// All balance numbers live here. Everything is invented for the game: arcade timers, made-up strains and prices.
using System.Collections.Generic;

namespace SecondShift.Core
{
    public sealed class Strain
    {
        public string Name, Bud, Accent, Blurb;
        public int Seed, Seconds, Yield, Price;
    }

    public sealed class Tool
    {
        public string Name, Blurb;
        public int Cost, Charges, PerFill;
        public bool Wide;
        public double Zone; // half-width of the sweet spot on the fill gauge (0..1)
    }

    public sealed class CustomerInfo
    {
        public string Id, Name, Strain, Place;
        public int Left;
    }

    public readonly struct Stage
    {
        public readonly double At;
        public readonly string Name;
        public Stage(double at, string name) { At = at; Name = name; }
    }

    public static class Balance
    {
        public const double MinutesPerSecond = 2; // one full day = 12 real minutes
        public const double ShiftStart = 16 * 60;
        public const double NightFrom = 20 * 60, NightTo = 5 * 60, NightBonus = 1.2;

        public const int StartMoney = 30, StartPots = 2, StartLights = 1, StartBaggies = 8, StartPorchSeeds = 2;

        public static readonly string[] StrainIds = { "porch", "couch", "midnight" };
        public static readonly string[] Grades = { "crisp", "plain" };

        // Seconds: real seconds of lit, watered growth. Price: what a plain bag sells for.
        public static readonly IReadOnlyDictionary<string, Strain> Strains = new Dictionary<string, Strain>
        {
            ["porch"] = new Strain { Name = "Porch Light", Seed = 4, Seconds = 90, Yield = 3, Price = 9, Bud = "#a5d64f", Accent = "#ffb547", Blurb = "Quick and cheap. Always left on." },
            ["couch"] = new Strain { Name = "Couch Tax", Seed = 10, Seconds = 130, Yield = 4, Price = 14, Bud = "#b48ae0", Accent = "#ff8fb0", Blurb = "You sit down. It collects." },
            ["midnight"] = new Strain { Name = "Midnight Oil", Seed = 22, Seconds = 180, Yield = 5, Price = 21, Bud = "#5f8fe6", Accent = "#7ff0d8", Blurb = "Slow, blue, worth the wait." },
        };

        public const double WaterSeconds = 50; // a full drink lasts this long
        public const double ThirstyAt = 0.3;
        public const double RefuseAbove = 0.75;
        public const int CareBonus = 1; // extra buds if it never ran dry

        // Growth fraction where each visible stage begins.
        public static readonly Stage[] Stages =
        {
            new Stage(0, "Sprout"), new Stage(0.12, "Seedling"), new Stage(0.3, "Young plant"),
            new Stage(0.52, "Bushy"), new Stage(0.76, "Budding"), new Stage(1, "Mature"),
        };

        public const int LightPrice = 60, LightMax = 4;
        public const double LightWidth = 1.95, LightDepth = 0.8;
        public static readonly double[] LightSlots = { -0.6, 0, 0.6 };
        public const int PotPrice = 15, PotMax = 12;
        public const double PotSize = 0.42;
        public const int BaggiesPrice = 5, BaggiesCount = 5;

        public static readonly Tool[] Cans =
        {
            new Tool { Name = "Tin Can", Charges = 4, Cost = 0, Blurb = "Four pours. Leaks a little." },
            new Tool { Name = "Big Can", Charges = 10, Cost = 40, Blurb = "Ten pours before you see the sink again." },
            new Tool { Name = "Shower Can", Charges = 16, Cost = 130, Wide = true, Blurb = "One pour waters every pot under the same light." },
        };

        public static readonly Tool[] Packing =
        {
            new Tool { Name = "Folding Table Method", PerFill = 1, Zone = 0.07, Cost = 0, Blurb = "You, a scoop, and optimism." },
            new Tool { Name = "Foot Sealer", PerFill = 2, Zone = 0.085, Cost = 90, Blurb = "Two bags per fill, bigger sweet spot." },
            new Tool { Name = "Bag-O-Matic", PerFill = 4, Zone = 0.105, Cost = 240, Blurb = "Four bags per fill. Rattles the neighbors." },
        };
        public const double CrispBonus = 1.25; // well-filled bags sell for this much more

        public static readonly CustomerInfo[] Customers =
        {
            new CustomerInfo { Id = "dez", Name = "Dez", Strain = "porch", Left = 4, Place = "at the basketball court" },
            new CustomerInfo { Id = "vern", Name = "Vern", Strain = "couch", Left = 3, Place = "in the park" },
        };
        public const int Appetite = 12, CravingMin = 3, CravingMax = 6;
        public const double RegenSeconds = 8, CravingBonus = 1.4;
    }
}
