// Game rules. No rendering and no Unity types, so the whole economy can be tested outside the editor.
using System;
using System.Collections.Generic;
using System.Linq;

namespace SecondShift.Core
{
    public readonly struct Point
    {
        public readonly double X, Z;
        public Point(double x, double z) { X = x; Z = z; }
    }

    public readonly struct Result
    {
        public readonly bool Ok;
        public readonly string Reason;
        public readonly int Count;
        Result(bool ok, string reason, int count) { Ok = ok; Reason = reason; Count = count; }
        public static Result Yes(int count = 0) => new Result(true, null, count);
        public static Result No(string reason) => new Result(false, reason, 0);
    }

    public sealed class PlantInfo
    {
        public bool Empty, Lit, Mature, Perfect;
        public string Name, Strain, StageName, Need, Status;
        public double Progress, Water;
        public int Stage, Left;
    }

    public sealed class ShopItem
    {
        public string Id, Icon, Group, Name, Note;
        public int Price;
        public int? Owned, Left, Many;
    }

    public sealed class QuoteLine
    {
        public string Strain, Grade;
        public bool Craved;
        public int Qty, Unit, Total;
    }

    public sealed class Quote
    {
        public bool Ok, Night;
        public string Reason;
        public List<QuoteLine> Lines = new List<QuoteLine>();
        public int Count, Total;
    }

    /// <summary>What to do next. Target: a place, a person or "item:id".</summary>
    public readonly struct Objective
    {
        public readonly string Text, Target;
        public Objective(string text, string target) { Text = text; Target = target; }
    }

    public sealed class GameState
    {
        const double Day = 1440;
        static readonly int[] Cos = { 1, 0, -1, 0 }, Sin = { 0, 1, 0, -1 };

        public SaveData Data { get; }
        readonly Func<double> rng;

        public event Action Changed, LayoutChanged, Ripened;

        public GameState(SaveData data = null, Func<double> rng = null)
        {
            Data = data ?? new SaveData();
            this.rng = rng ?? new Random().NextDouble;
        }

        /// <summary>Offset a point by a local x/z on something turned Rot quarter turns.</summary>
        public static Point ToWorld(Placed i, double lx, double lz)
        {
            int c = Cos[i.Rot & 3], s = Sin[i.Rot & 3];
            return new Point(i.X + lx * c + lz * s, i.Z - lx * s + lz * c);
        }

        public static Point ToLocal(Placed i, double x, double z)
        {
            int c = Cos[i.Rot & 3], s = Sin[i.Rot & 3];
            double dx = x - i.X, dz = z - i.Z;
            return new Point(dx * c - dz * s, dx * s + dz * c);
        }

        // ---- Lookups ----
        public List<Placed> Lights => Data.Placed.Where(p => p.Type == "light").ToList();
        public List<Placed> Pots => Data.Placed.Where(p => p.Type == "pot").ToList();
        public Placed Item(int id) => Data.Placed.Find(p => p.Id == id);
        public Tool Can => Balance.Cans[Data.Can.Level];
        public Tool Packing => Balance.Packing[Data.Packing];
        public int BudTotal => Data.Buds.Values.Sum();
        public int SeedTotal => Data.Seeds.Values.Sum();
        public int BagTotal => Data.Bags.Values.Sum(b => b.Total);
        public int OwnedPots => Data.Pots + Pots.Count;
        public int OwnedLights => Data.Lights + Lights.Count;
        public bool IsNight => Data.Clock.Minutes >= Balance.NightFrom || Data.Clock.Minutes < Balance.NightTo;

        /// <summary>The grow light a pot is standing under, if any.</summary>
        public Placed LightFor(Placed pot) => Data.Placed.Find(l =>
        {
            if (l.Type != "light") return false;
            var p = ToLocal(l, pot.X, pot.Z);
            return Math.Abs(p.X) <= Balance.LightWidth / 2 && Math.Abs(p.Z) <= Balance.LightDepth / 2;
        });

        public List<Placed> PotsUnder(Placed light) => Pots.Where(p => LightFor(p) == light).ToList();

        public List<Point> FreeSlots(Placed light, int? ignoreId = null)
        {
            var taken = PotsUnder(light).Where(p => p.Id != ignoreId).ToList();
            return Balance.LightSlots.Select(lx => ToWorld(light, lx, 0))
                .Where(s => !taken.Any(p => Math.Sqrt((p.X - s.X) * (p.X - s.X) + (p.Z - s.Z) * (p.Z - s.Z)) < 0.4)).ToList();
        }

        /// <summary>Everything the UI needs to know about one pot.</summary>
        public PlantInfo InfoFor(Placed pot)
        {
            bool lit = LightFor(pot) != null;
            var p = pot.Plant;
            if (p == null) return new PlantInfo { Empty = true, Lit = lit, Need = lit ? null : "light", Status = lit ? "Empty. Ready for a seed." : "Not under a grow light." };
            var def = Balance.Strains[p.Strain];
            double progress = Math.Min(1, p.Grown / def.Seconds);
            bool mature = progress >= 1;
            int stage = 0;
            while (stage < Balance.Stages.Length - 1 && progress >= Balance.Stages[stage + 1].At) stage++;
            string need = mature ? "harvest" : !lit ? "light" : p.Water <= Balance.ThirstyAt ? "water" : null;
            string status = need switch
            {
                "harvest" => "Ready to harvest.",
                "light" => "Needs light. Move it under a grow light.",
                "water" => p.Water > 0 ? "Getting thirsty." : p.Watered ? "Bone dry. Growth has stopped." : "Needs its first drink to start growing.",
                _ => "Happy. Leave it alone.",
            };
            return new PlantInfo
            {
                Name = def.Name, Strain = p.Strain, Progress = progress, Mature = mature, Stage = stage, StageName = Balance.Stages[stage].Name,
                Water = p.Water, Lit = lit, Need = need, Left = (int)Math.Ceiling(def.Seconds - p.Grown), Status = status, Perfect = !p.Dried,
            };
        }

        // ---- Time ----
        public void Tick(double dt)
        {
            var clock = Data.Clock;
            clock.Minutes += dt * Balance.MinutesPerSecond;
            while (clock.Minutes >= Day) { clock.Minutes -= Day; clock.Day++; }

            bool ripe = false;
            foreach (var pot in Data.Placed)
            {
                var p = pot.Plant;
                if (p == null) continue;
                double total = Balance.Strains[p.Strain].Seconds;
                if (p.Grown >= total) continue;
                // Works for any dt: it can only grow for as long as the water lasts.
                double wet = Math.Min(dt, p.Water * Balance.WaterSeconds);
                if (LightFor(pot) != null) p.Grown = Math.Min(total, p.Grown + wet);
                p.Water = Math.Max(0, p.Water - dt / Balance.WaterSeconds);
                if (p.Grown >= total) ripe = true;
                else if (p.Water == 0 && p.Watered) p.Dried = true;
            }
            foreach (var c in Data.Customers.Values)
            {
                if (c.Appetite >= Balance.Appetite) { c.Regen = 0; continue; }
                c.Regen += dt;
                double n = Math.Floor(c.Regen / Balance.RegenSeconds);
                c.Regen -= n * Balance.RegenSeconds;
                c.Appetite = (int)Math.Min(Balance.Appetite, c.Appetite + n);
            }
            if (ripe) { Ripened?.Invoke(); Changed?.Invoke(); }
        }

        /// <summary>Skip to the next 4:00 PM. Plants only grow until their water runs out.</summary>
        public void Sleep()
        {
            double skipped = (Balance.ShiftStart - Data.Clock.Minutes + Day - 0.001) % Day + 0.001;
            Tick(skipped / Balance.MinutesPerSecond);
            Data.Clock.Minutes = Balance.ShiftStart;
            Changed?.Invoke();
        }

        // ---- Shop ----
        /// <summary>Everything Pilar sells right now, with live prices and limits.</summary>
        public List<ShopItem> Catalog()
        {
            var d = Data;
            var items = Balance.StrainIds.Select(s =>
            {
                var st = Balance.Strains[s];
                return new ShopItem { Id = $"seed:{s}", Icon = $"seed:{s}", Group = "Seeds", Name = $"{st.Name} seed", Note = $"{st.Blurb} {st.Seconds}s to grow, ${st.Price} a bag.", Price = st.Seed, Owned = d.Seeds[s], Many = 3 };
            }).ToList();
            items.Add(new ShopItem { Id = "pot", Icon = "pot", Group = "Growing", Name = "Planting pot", Note = "Holds one plant. Reusable.", Price = Balance.PotPrice, Owned = OwnedPots, Left = Balance.PotMax - OwnedPots });
            items.Add(new ShopItem { Id = "light", Icon = "light", Group = "Growing", Name = "Grow light", Note = "Fits three pots underneath.", Price = Balance.LightPrice, Owned = OwnedLights, Left = Balance.LightMax - OwnedLights });
            items.Add(Upgrade("can", $"can:{Math.Min(d.Can.Level + 1, Balance.Cans.Length - 1)}", "Growing", Balance.Cans, d.Can.Level, $" Replaces your {Can.Name}."));
            items.Add(new ShopItem { Id = "baggies", Icon = "baggies", Group = "Packaging", Name = $"{Balance.BaggiesCount} empty baggies", Note = "One bud each.", Price = Balance.BaggiesPrice, Owned = d.Baggies, Many = 3 });
            items.Add(Upgrade("packing", "packing", "Packaging", Balance.Packing, d.Packing, " Delivered to your bench."));
            return items;
        }

        static ShopItem Upgrade(string id, string icon, string group, Tool[] tiers, int level, string suffix)
        {
            bool more = level + 1 < tiers.Length;
            var t = tiers[more ? level + 1 : level];
            return new ShopItem { Id = id, Icon = icon, Group = group, Name = t.Name, Note = more ? t.Blurb + suffix : t.Blurb, Price = more ? t.Cost : 0, Left = more ? 1 : 0 };
        }

        public Result Buy(string id, int count = 1)
        {
            var d = Data;
            var item = Catalog().Find(i => i.Id == id);
            if (item == null || count < 1) return Result.No("Bad order.");
            if (item.Left < count) return Result.No("That is all you can have.");
            long cost = (long)item.Price * count;
            if (d.Money < cost) return Result.No("Not enough cash.");
            d.Money -= (int)cost;
            if (id.StartsWith("seed:")) { string s = id.Substring(5); d.Seeds[s] += count; d.Tried[s] = true; }
            else if (id == "pot") d.Pots += count;
            else if (id == "light") d.Lights += count;
            else if (id == "baggies") d.Baggies += count * Balance.BaggiesCount;
            else if (id == "can") { d.Can.Level++; d.Can.Charges = Can.Charges; }
            else if (id == "packing") d.Packing++;
            Changed?.Invoke();
            return Result.Yes((int)cost);
        }

        /// <summary>What you need but can't pay for with nothing left to sell. Pilar spots you, so nobody gets stuck.</summary>
        public string Handout
        {
            get
            {
                if (BagTotal > 0) return null;
                if (BudTotal > 0) return Data.Baggies == 0 && Data.Money < Balance.BaggiesPrice ? "baggies" : null;
                if (SeedTotal == 0 && !Pots.Any(p => p.Plant != null) && Data.Money < Balance.Strains["porch"].Seed) return "seed";
                return null;
            }
        }

        public Result TakeHandout()
        {
            string what = Handout;
            if (what == null) return Result.No("You can pay.");
            if (what == "seed") Data.Seeds["porch"]++;
            else Data.Baggies += Balance.BaggiesCount;
            Changed?.Invoke();
            return Result.Yes();
        }

        // ---- Furniture ----
        public Result Place(string type, double x, double z, int rot = 0)
        {
            bool light = type == "light";
            if ((light ? Data.Lights : Data.Pots) < 1) return Result.No("You have none to place.");
            if (light) Data.Lights--; else Data.Pots--;
            var item = new Placed { Id = Data.NextId++, Type = type, X = x, Z = z, Rot = rot };
            Data.Placed.Add(item);
            Moved();
            return Result.Yes(item.Id);
        }

        /// <summary>Moving a light carries the pots under it along.</summary>
        public Result Move(int id, double x, double z, int rot = 0)
        {
            var item = Item(id);
            if (item == null) return Result.No("Gone.");
            var riders = item.Type == "light" ? PotsUnder(item).Select(p => (p, at: ToLocal(item, p.X, p.Z))).ToList() : new List<(Placed p, Point at)>();
            item.X = x; item.Z = z; item.Rot = rot;
            foreach (var (p, at) in riders) { var w = ToWorld(item, at.X, at.Z); p.X = w.X; p.Z = w.Z; }
            Moved();
            return Result.Yes();
        }

        public Result Stow(int id)
        {
            var item = Item(id);
            if (item == null) return Result.No("Gone.");
            if (item.Plant != null) return Result.No("Something is growing in it.");
            if (item.Type == "light" && PotsUnder(item).Count > 0) return Result.No("Move the pots out first.");
            Data.Placed.Remove(item);
            if (item.Type == "light") Data.Lights++; else Data.Pots++;
            Moved();
            return Result.Yes();
        }

        void Moved() { LayoutChanged?.Invoke(); Changed?.Invoke(); }

        // ---- Growing ----
        public Result PlantSeed(int potId, string strain)
        {
            var pot = Item(potId);
            if (pot == null || pot.Type != "pot") return Result.No("No pot there.");
            if (pot.Plant != null) return Result.No("That pot is taken.");
            if (LightFor(pot) == null) return Result.No("Put the pot under a grow light first.");
            if (!Data.Seeds.TryGetValue(strain, out int n) || n < 1) return Result.No("You have none of those seeds.");
            Data.Seeds[strain]--;
            pot.Plant = new Plant { Strain = strain };
            Changed?.Invoke();
            return Result.Yes();
        }

        static bool Done(Plant p) => p.Grown >= Balance.Strains[p.Strain].Seconds;

        public Result CanWater(int potId)
        {
            var p = Item(potId)?.Plant;
            if (p == null) return Result.No("Nothing to water.");
            if (Done(p)) return Result.No("It is done growing.");
            if (Data.Can.Charges < 1) return Result.No("The can is empty. Fill it at the kitchen sink.");
            if (p.Water > Balance.RefuseAbove) return Result.No("It's had plenty. Don't drown it.");
            return Result.Yes();
        }

        public Result Water(int potId)
        {
            var can = CanWater(potId);
            if (!can.Ok) return can;
            var pot = Item(potId);
            var light = LightFor(pot);
            var group = Can.Wide && light != null ? PotsUnder(light) : new List<Placed> { pot };
            int count = 0;
            foreach (var p in group.Select(g => g.Plant))
            {
                if (p == null || Done(p)) continue;
                p.Water = 1;
                p.Watered = true;
                count++;
            }
            Data.Can.Charges--;
            Changed?.Invoke();
            return Result.Yes(count);
        }

        public Result FillCan()
        {
            if (Data.Can.Charges >= Can.Charges) return Result.No("The can is already full.");
            Data.Can.Charges = Can.Charges;
            Changed?.Invoke();
            return Result.Yes();
        }

        public Result Harvest(int potId)
        {
            var pot = Item(potId);
            var p = pot?.Plant;
            if (p == null || !Done(p)) return Result.No("Not ready yet.");
            int count = Balance.Strains[p.Strain].Yield + (p.Dried ? 0 : Balance.CareBonus);
            Data.Buds[p.Strain] += count;
            Data.Stats.Harvested += count;
            pot.Plant = null;
            Changed?.Invoke();
            return Result.Yes(count);
        }

        // ---- Packaging ----
        public Result Pack(string strain, string grade)
        {
            var d = Data;
            if (!Balance.Grades.Contains(grade) || !Balance.Strains.ContainsKey(strain)) return Result.No("Bad bag.");
            int count = Math.Min(Packing.PerFill, Math.Min(d.Buds[strain], d.Baggies));
            if (count < 1) return Result.No(d.Baggies < 1 ? "Out of baggies." : "No buds to pack.");
            d.Buds[strain] -= count;
            d.Baggies -= count;
            d.Bags[strain][grade] += count;
            d.Stats.Packed += count;
            Changed?.Invoke();
            return Result.Yes(count);
        }

        // ---- Selling ----
        // Floor(x + .5) rather than Math.Round: C# rounds halves to even, the original rounds them up.
        public int PriceOf(string strain, string grade, bool craved = false) => (int)Math.Floor(
            Balance.Strains[strain].Price * (grade == "crisp" ? Balance.CrispBonus : 1) * (craved ? Balance.CravingBonus : 1) * (IsNight ? Balance.NightBonus : 1) + 0.5);

        /// <summary>Fill an order with the most valuable bags this customer will take.</summary>
        public Dictionary<string, Bags> BestCart(string customerId)
        {
            var c = Data.Customers[customerId];
            var units = from s in Balance.StrainIds from g in Balance.Grades from _ in Enumerable.Range(0, Data.Bags[s][g]) select (s, g);
            var cart = SaveData.PerStrain(_ => new Bags());
            foreach (var (s, g) in units.OrderByDescending(u => u.s == c.Craving.Strain).ThenByDescending(u => PriceOf(u.s, u.g)).Take(c.Appetite)) cart[s][g]++;
            return cart;
        }

        /// <summary>Price a cart. Craved units earn the bonus, crisp ones first.</summary>
        public Quote QuoteFor(string customerId, Dictionary<string, Bags> cart)
        {
            var c = Data.Customers[customerId];
            var q = new Quote { Night = IsNight };
            int wanted = c.Craving.Left;
            foreach (var s in Balance.StrainIds)
                foreach (var g in Balance.Grades)
                {
                    int n = cart.TryGetValue(s, out var b) ? b[g] : 0;
                    if (n < 0 || n > Data.Bags[s][g]) return new Quote { Reason = "You do not have that." };
                    if (n == 0) continue;
                    q.Count += n;
                    int hot = s == c.Craving.Strain ? Math.Min(n, wanted) : 0;
                    wanted -= hot;
                    foreach (var (qty, craved) in new[] { (hot, true), (n - hot, false) })
                    {
                        if (qty == 0) continue;
                        int unit = PriceOf(s, g, craved);
                        q.Lines.Add(new QuoteLine { Strain = s, Grade = g, Craved = craved, Qty = qty, Unit = unit, Total = qty * unit });
                    }
                }
            if (q.Count > c.Appetite) return new Quote { Reason = "They will not take that many." };
            q.Ok = true;
            q.Total = q.Lines.Sum(l => l.Total);
            return q;
        }

        public Quote Sell(string customerId, Dictionary<string, Bags> cart)
        {
            var q = QuoteFor(customerId, cart);
            if (!q.Ok) return q;
            if (q.Count == 0) return new Quote { Reason = "Nothing to sell." };
            var c = Data.Customers[customerId];
            foreach (var l in q.Lines)
            {
                Data.Bags[l.Strain][l.Grade] -= l.Qty;
                if (l.Craved) c.Craving.Left -= l.Qty;
            }
            c.Appetite -= q.Count;
            Data.Money += q.Total;
            Data.Stats.Sold += q.Count;
            Data.Stats.Earned += q.Total;
            if (c.Craving.Left <= 0) c.Craving = RollCraving(c.Craving.Strain);
            Changed?.Invoke();
            return q;
        }

        /// <summary>Someone wants something you've grown, or the next strain up. Rarely the same thing twice.</summary>
        Craving RollCraving(string last)
        {
            string next = Balance.StrainIds.FirstOrDefault(s => !Data.Tried[s]);
            var pool = Balance.StrainIds.Where(s => Data.Tried[s] || s == next).ToList();
            if (pool.Count > 1) pool.Remove(last);
            string strain = pool[(int)(rng() * pool.Count)];
            return new Craving { Strain = strain, Left = Balance.CravingMin + (int)(rng() * (Balance.CravingMax - Balance.CravingMin + 1)) };
        }

        // ---- Guidance ----
        static readonly string[] Wishes = { "pot", "light", "can", "packing" };

        Objective? SellGoal()
        {
            if (BagTotal == 0) return null;
            var open = Balance.Customers.Where(c => Data.Customers[c.Id].Appetite > 0).ToList();
            var who = open.Find(c => Data.Bags[Data.Customers[c.Id].Craving.Strain].Total > 0) ?? open.FirstOrDefault();
            return who == null ? (Objective?)null : new Objective($"Sell your bags to {who.Name} {who.Place}.", who.Id);
        }

        /// <summary>What the player should probably do next. away: out of the apartment.</summary>
        public Objective NextObjective(bool away = false)
        {
            var d = Data;
            string At(Placed pot) => $"item:{pot.Id}";
            var pots = Pots.Select(pot => (pot, info: InfoFor(pot))).ToList();
            (Placed pot, PlantInfo info) Needs(string n) => pots.Find(p => !p.info.Empty && p.info.Need == n);
            var lights = Lights;
            var light = lights.Find(l => FreeSlots(l).Count > 0);

            var selling = SellGoal();
            if (away && selling != null) return selling.Value; // finish the trip before nagging about chores at home

            if (lights.Count == 0 && d.Lights > 0) return new Objective("Press Tab and place your grow light in the apartment.", "room");
            var ripe = Needs("harvest");
            if (ripe.pot != null) return new Objective($"Your {ripe.info.Name} is ready. Harvest it.", At(ripe.pot));
            var dry = Needs("water");
            if (dry.pot != null && d.Can.Charges < 1) return new Objective("A plant is thirsty and the can is empty. Fill it at the kitchen sink.", "sink");
            if (dry.pot != null) return new Objective($"Water the {dry.info.Name}.", At(dry.pot));
            var dark = Needs("light");
            if (dark.pot != null) return new Objective("A plant is in the dark. Look at it and press F to move it.", At(dark.pot));
            if (d.Pots > 0 && light != null) return new Objective("Press Tab and place a pot under the grow light.", At(light));
            var empty = pots.Find(p => p.info.Empty && p.info.Lit);
            if (empty.pot != null && SeedTotal > 0) return new Objective("Plant a seed in the empty pot.", At(empty.pot));
            if (BudTotal > 0 && d.Baggies > 0) return new Objective("Pack your buds at the workbench.", "bench");
            if (selling != null) return selling.Value;
            if (BudTotal > 0) return new Objective("You need baggies. Pilar sells them at Mostly Open.", "pilar");
            if (empty.pot != null) return new Objective("Buy seeds from Pilar at Mostly Open.", "pilar");
            if (d.Lights > 0) return new Objective("Press Tab and place your grow light in the apartment.", "room");
            var growing = pots.Where(p => !p.info.Empty).ToList();
            if (growing.Count > 0)
            {
                int soon = growing.Min(p => p.info.Left);
                var want = Catalog().Find(i => Wishes.Contains(i.Id) && i.Left > 0 && d.Money >= i.Price);
                if (want != null && soon > 25) return new Objective($"Growing. {soon}s to go. You can afford a {want.Name} at Mostly Open.", "pilar");
                return new Objective($"Growing nicely. {soon}s until the next harvest. Keep them watered.", "room");
            }
            return new Objective("Visit Pilar at Mostly Open for supplies.", "pilar");
        }

        public static string FormatClock(double minutes)
        {
            int m = (int)Math.Floor(minutes / 5) * 5; // tick in fives so the HUD isn't frantic
            int h = m / 60 % 24;
            return $"{(h % 12 == 0 ? 12 : h % 12)}:{m % 60:00} {(h < 12 ? "AM" : "PM")}";
        }
    }
}
