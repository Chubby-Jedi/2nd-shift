// The saved game. Field names match the browser version's JSON exactly, so its saves load here unchanged.
using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;

namespace SecondShift.Core
{
    public sealed class Bags
    {
        [JsonProperty("crisp")] public int Crisp;
        [JsonProperty("plain")] public int Plain;
        [JsonIgnore] public int Total => Crisp + Plain;
        [JsonIgnore]
        public int this[string grade]
        {
            get => grade == "crisp" ? Crisp : Plain;
            set { if (grade == "crisp") Crisp = value; else Plain = value; }
        }
    }

    public sealed class CanState
    {
        [JsonProperty("level")] public int Level;
        [JsonProperty("charges")] public int Charges;
    }

    public sealed class Plant
    {
        [JsonProperty("strain")] public string Strain;
        [JsonProperty("grown")] public double Grown;
        [JsonProperty("water")] public double Water;
        [JsonProperty("watered")] public bool Watered;
        [JsonProperty("dried")] public bool Dried;
    }

    public sealed class Placed
    {
        [JsonProperty("id")] public int Id;
        [JsonProperty("type")] public string Type; // "pot" or "light"
        [JsonProperty("x")] public double X;
        [JsonProperty("z")] public double Z;
        [JsonProperty("rot")] public int Rot; // quarter turns
        [JsonProperty("plant")] public Plant Plant;
        public bool ShouldSerializePlant() => Type == "pot";
    }

    public sealed class Craving
    {
        [JsonProperty("strain")] public string Strain;
        [JsonProperty("left")] public int Left;
    }

    public sealed class Customer
    {
        [JsonProperty("appetite")] public int Appetite;
        [JsonProperty("regen")] public double Regen;
        [JsonProperty("craving")] public Craving Craving;
    }

    public sealed class ClockState
    {
        [JsonProperty("day")] public int Day = 1;
        [JsonProperty("minutes")] public double Minutes = Balance.ShiftStart;
    }

    public sealed class PlayerSpot
    {
        [JsonProperty("x")] public double X;
        [JsonProperty("z")] public double Z;
        [JsonProperty("yaw")] public double Yaw;
        [JsonProperty("pitch")] public double Pitch;
    }

    public sealed class Stats
    {
        [JsonProperty("sold")] public int Sold;
        [JsonProperty("earned")] public int Earned;
        [JsonProperty("harvested")] public int Harvested;
        [JsonProperty("packed")] public int Packed;
    }

    public sealed class SaveData
    {
        [JsonProperty("version")] public int Version = 2;
        [JsonProperty("money")] public int Money = Balance.StartMoney;
        [JsonProperty("seeds")] public Dictionary<string, int> Seeds = PerStrain(s => s == "porch" ? Balance.StartPorchSeeds : 0);
        [JsonProperty("pots")] public int Pots = Balance.StartPots; // carried, not yet placed
        [JsonProperty("lights")] public int Lights = Balance.StartLights;
        [JsonProperty("baggies")] public int Baggies = Balance.StartBaggies;
        [JsonProperty("buds")] public Dictionary<string, int> Buds = PerStrain(_ => 0);
        [JsonProperty("bags")] public Dictionary<string, Bags> Bags = PerStrain(_ => new Bags());
        [JsonProperty("can")] public CanState Can = new CanState { Charges = Balance.Cans[0].Charges };
        [JsonProperty("packing")] public int Packing;
        [JsonProperty("placed")] public List<Placed> Placed = new List<Placed>();
        [JsonProperty("nextId")] public int NextId = 1;
        [JsonProperty("tried")] public Dictionary<string, bool> Tried = PerStrain(s => s == "porch");
        [JsonProperty("customers")]
        public Dictionary<string, Customer> Customers = Balance.Customers.ToDictionary(c => c.Id,
            c => new Customer { Appetite = Balance.Appetite, Craving = new Craving { Strain = c.Strain, Left = c.Left } });
        [JsonProperty("clock")] public ClockState Clock = new ClockState();
        [JsonProperty("player")] public PlayerSpot Player;
        [JsonProperty("stats")] public Stats Stats = new Stats();
        /// <summary>Set once on a Phase 1 save that was just converted, so the game can explain itself.</summary>
        [JsonProperty("migrated", DefaultValueHandling = DefaultValueHandling.Ignore)] public bool Migrated;

        public static Dictionary<string, T> PerStrain<T>(Func<string, T> make) => Balance.StrainIds.ToDictionary(s => s, make);
    }
}
