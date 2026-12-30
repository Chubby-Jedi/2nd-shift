// Turns stored text into a valid game. Reads browser saves (versions 1 and 2) and repairs damaged ones.
using System;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace SecondShift.Core
{
    public static class SaveCodec
    {
        public const string Key = "2nd-shift/save"; // same key the browser version uses in localStorage

        public static string Write(SaveData data) => JsonConvert.SerializeObject(data);

        /// <summary>A playable game, or null if the text is hopeless.</summary>
        public static SaveData Read(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;
            JObject raw;
            try { raw = JToken.Parse(text) as JObject; } catch (JsonException) { return null; }
            if (raw == null) return null;
            double? version = Number(raw["version"]);
            return version == 2 ? Repair(raw) : version == 1 ? FromPhase1(raw) : null;
        }

        static double? Number(JToken t)
        {
            if (t == null || (t.Type != JTokenType.Integer && t.Type != JTokenType.Float)) return null;
            double v;
            try { v = t.Value<double>(); } catch (OverflowException) { return null; }
            return double.IsNaN(v) || double.IsInfinity(v) ? (double?)null : v;
        }

        static JToken Get(JToken t, string key) => (t as JObject)?[key];
        static int Count(JToken t, int fallback = 0) { var v = Number(t); return v >= 0 ? (int)Math.Min(int.MaxValue, Math.Floor(v.Value)) : fallback; }
        static bool Yes(JToken t) => t != null && t.Type == JTokenType.Boolean && t.Value<bool>();
        static string Strain(JToken t) => t != null && t.Type == JTokenType.String && Balance.Strains.ContainsKey(t.Value<string>()) ? t.Value<string>() : null;

        static void Common(JObject raw, SaveData d)
        {
            var clock = raw["clock"];
            d.Clock.Day = Math.Max(1, Count(Get(clock, "day"), 1));
            d.Clock.Minutes = Math.Max(0, (Number(Get(clock, "minutes")) ?? d.Clock.Minutes) % 1440);
            var p = raw["player"];
            double? x = Number(Get(p, "x")), z = Number(Get(p, "z")), yaw = Number(Get(p, "yaw")), pitch = Number(Get(p, "pitch"));
            if (x != null && z != null && yaw != null && pitch != null) d.Player = new PlayerSpot { X = x.Value, Z = z.Value, Yaw = yaw.Value, Pitch = pitch.Value };
        }

        /// <summary>Phase 1 saves: the old business is bought out at full price, so nobody loses progress.</summary>
        static SaveData FromPhase1(JObject raw)
        {
            var d = new SaveData();
            JToken hum = raw["hum"], st = raw["station"];
            var q = Get(st, "quality");
            int each = q?.Type == JTokenType.String ? q.Value<string>() switch { "clean" => 11, "resonant" => 17, _ => 6 } : 6;
            long worth = Count(raw["money"]) + Count(raw["jars"]) * 4L + Count(Get(hum, "flat")) * 6L + Count(Get(hum, "clean")) * 11L + Count(Get(hum, "resonant")) * 17L
                + Count(Get(st, "batch")) * (long)each + new[] { 0, 70, 250 }[Math.Min(2, Count(Get(st, "level")))];
            d.Money = (int)Math.Min(int.MaxValue, Math.Max(d.Money, worth));
            Common(raw, d);
            d.Migrated = true;
            return d;
        }

        static SaveData Repair(JObject raw)
        {
            var d = new SaveData();
            Common(raw, d);
            d.Money = Count(raw["money"]);
            d.Baggies = Count(raw["baggies"]);
            foreach (var s in Balance.StrainIds)
            {
                d.Seeds[s] = Count(Get(raw["seeds"], s));
                d.Buds[s] = Count(Get(raw["buds"], s));
                foreach (var g in Balance.Grades) d.Bags[s][g] = Count(Get(Get(raw["bags"], s), g));
                d.Tried[s] = Yes(Get(raw["tried"], s)) || d.Seeds[s] > 0;
            }
            var stats = raw["stats"];
            d.Stats = new Stats { Sold = Count(Get(stats, "sold")), Earned = Count(Get(stats, "earned")), Harvested = Count(Get(stats, "harvested")), Packed = Count(Get(stats, "packed")) };
            d.Can.Level = Math.Min(Count(Get(raw["can"], "level")), Balance.Cans.Length - 1);
            d.Can.Charges = Math.Min(Count(Get(raw["can"], "charges")), Balance.Cans[d.Can.Level].Charges);
            d.Packing = Math.Min(Count(raw["packing"]), Balance.Packing.Length - 1);

            int lights = Balance.LightMax, pots = Balance.PotMax;
            foreach (var it in raw["placed"] as JArray ?? new JArray())
            {
                var t = Get(it, "type");
                string type = t?.Type == JTokenType.String ? t.Value<string>() : null;
                double? x = Number(Get(it, "x")), z = Number(Get(it, "z"));
                if ((type != "pot" && type != "light") || x == null || z == null || (type == "light" ? lights : pots) < 1) continue;
                if (type == "light") lights--; else pots--;
                var item = new Placed { Id = d.NextId++, Type = type, X = x.Value, Z = z.Value, Rot = Count(Get(it, "rot")) % 4 };
                var p = Get(it, "plant");
                string strain = type == "pot" ? Strain(Get(p, "strain")) : null;
                if (strain != null)
                    item.Plant = new Plant
                    {
                        Strain = strain,
                        Grown = Math.Min(Balance.Strains[strain].Seconds, Math.Max(0, Number(Get(p, "grown")) ?? 0)),
                        Water = Math.Min(1, Math.Max(0, Number(Get(p, "water")) ?? 0)),
                        Watered = Yes(Get(p, "watered")),
                        Dried = Yes(Get(p, "dried")),
                    };
                d.Placed.Add(item);
            }
            d.Pots = Math.Min(Count(raw["pots"]), pots);
            d.Lights = Math.Min(Count(raw["lights"]), lights);
            // Never hand back a game with nothing to grow in.
            if (lights == Balance.LightMax && d.Lights == 0) d.Lights = 1;
            if (pots == Balance.PotMax && d.Pots == 0) d.Pots = 1;

            foreach (var pair in d.Customers)
            {
                var r = Get(raw["customers"], pair.Key);
                var c = pair.Value;
                c.Appetite = Math.Min(Balance.Appetite, Count(Get(r, "appetite"), Balance.Appetite));
                c.Regen = Math.Max(0, Number(Get(r, "regen")) ?? 0);
                string strain = Strain(Get(Get(r, "craving"), "strain"));
                int left = Count(Get(Get(r, "craving"), "left"));
                if (strain != null && left > 0) c.Craving = new Craving { Strain = strain, Left = Math.Min(Balance.CravingMax, left) };
            }
            return d;
        }
    }
}
