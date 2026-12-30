// The packing interaction: hold to fill a bag, let go inside the marked band.
using System;

namespace SecondShift.Core
{
    public sealed class Filler
    {
        const double Speed = 0.7; // bags per second at the start; it speeds up as it pours
        readonly double zone;
        readonly Func<double> rng;

        public double Level { get; private set; }
        public double Center { get; private set; }
        public bool Pouring { get; private set; }

        public Filler(double zone, Func<double> rng = null) { this.zone = zone; this.rng = rng ?? new Random().NextDouble; Reset(); }

        public void Reset() { Level = 0; Pouring = false; Center = 0.6 + rng() * 0.27; }

        public void Start() { if (!Pouring) { Level = 0; Pouring = true; } }

        /// <summary>True when it overflowed and must be let go.</summary>
        public bool Update(double dt)
        {
            if (!Pouring) return false;
            Level = Math.Min(1, Level + dt * Speed * (0.6 + Level));
            return Level >= 1;
        }

        /// <summary>"crisp", "plain", "tap" (barely touched it, no bag used) or null.</summary>
        public string Release()
        {
            if (!Pouring) return null;
            Pouring = false;
            if (Level < 0.12) return "tap";
            return Math.Abs(Level - Center) <= zone ? "crisp" : "plain";
        }
    }
}
