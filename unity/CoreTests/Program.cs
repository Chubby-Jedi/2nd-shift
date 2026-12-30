// Replays trace.json against the C# rules. Any difference from the JavaScript original is a failure.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SecondShift.Core;

static class Program
{
    static int checks, fails;

    static void Same(JToken want, object got, string where)
    {
        checks++;
        string diff = Diff(want, got as JToken ?? (got == null ? JValue.CreateNull() : JToken.FromObject(got)), "");
        if (diff == null) return;
        if (fails++ < 12) Console.WriteLine($"FAIL {where}{diff}");
    }

    static string Diff(JToken a, JToken b, string path)
    {
        bool Num(JToken t) => t.Type == JTokenType.Integer || t.Type == JTokenType.Float;
        if (Num(a) && Num(b)) return Math.Abs((double)a - (double)b) < 1e-9 ? null : $" {path}: want {a}, got {b}";
        if (a is JObject x && b is JObject y)
            return x.Properties().Select(p => p.Name).Union(y.Properties().Select(p => p.Name))
                .Select(k => x[k] == null || y[k] == null ? $" {path}.{k}: only on one side" : Diff(x[k], y[k], $"{path}.{k}")).FirstOrDefault(d => d != null);
        if (a is JArray m && b is JArray n)
            return m.Count != n.Count ? $" {path}: want {m.Count} items, got {n.Count}" : m.Select((t, i) => Diff(t, n[i], $"{path}[{i}]")).FirstOrDefault(d => d != null);
        return JToken.DeepEquals(a, b) ? null : $" {path}: want {a}, got {b}";
    }

    static Func<double> Lcg(uint seed) => () => { unchecked { seed = seed * 1664525u + 1013904223u; } return seed / 4294967296.0; };

    static int Main()
    {
        var text = new StreamReader("trace.json");
        var trace = JObject.Load(new JsonTextReader(text));
        var omit = new JsonSerializer { NullValueHandling = NullValueHandling.Ignore, ContractResolver = new Newtonsoft.Json.Serialization.CamelCasePropertyNamesContractResolver() };

        foreach (var game in trace["games"])
        {
            var g = new GameState(game["start"].ToObject<SaveData>(new JsonSerializer { ObjectCreationHandling = ObjectCreationHandling.Replace }), Lcg((uint)game["seed"]));
            int i = 0;
            foreach (var s in game["steps"])
            {
                var a = (JArray)s["args"];
                string op = (string)s["op"], at = $"game {game["seed"]} step {i++} {op}";
                int? total = null;
                Result r;
                switch (op)
                {
                    case "tick": g.Tick((double)a[0]); r = Result.Yes(); break;
                    case "sleep": g.Sleep(); r = Result.Yes(); break;
                    case "buy": r = g.Buy((string)a[0], (int)a[1]); break;
                    case "takeHandout": r = g.TakeHandout(); break;
                    case "place": r = g.Place((string)a[0], (double)a[1], (double)a[2], (int)a[3]); break;
                    case "move": r = g.Move((int)a[0], (double)a[1], (double)a[2], (int)a[3]); break;
                    case "stow": r = g.Stow((int)a[0]); break;
                    case "plant": r = g.PlantSeed((int)a[0], (string)a[1]); break;
                    case "water": r = g.Water((int)a[0]); break;
                    case "fillCan": r = g.FillCan(); break;
                    case "harvest": r = g.Harvest((int)a[0]); break;
                    case "pack": r = g.Pack((string)a[0], (string)a[1]); break;
                    case "sell":
                        var q = g.Sell((string)a[0], a[1].ToObject<Dictionary<string, Bags>>());
                        r = q.Ok ? Result.Yes() : Result.No(q.Reason);
                        if (q.Ok) total = q.Total;
                        break;
                    default: throw new Exception(op);
                }
                Same(s["ok"], r.Ok, at + " ok");
                Same(s["reason"], r.Reason, at + " reason");
                Same(s["total"], total, at + " total");
                Same(s["goal"], JObject.FromObject(g.NextObjective(i % 2 == 0), omit), at + " goal");
                Same(s["cart"], g.BestCart((string)s["who"]), at + " cart");
                Same(s["catalog"], JArray.FromObject(g.Catalog(), omit), at + " catalog");
                Same(s["info"], g.Pots.Select(g.InfoFor).Select(p => new { empty = p.Empty, need = p.Need, status = p.Status, stage = p.Stage, left = p.Left, perfect = p.Perfect }).ToArray(), at + " info");
                if (s["data"] != null) Same(s["data"], g.Data, at + " data");
            }
        }

        int n = 0;
        foreach (var s in trace["saves"])
        {
            var got = SaveCodec.Read((string)s["raw"]);
            Same(s["want"], got, $"save {n}");
            if (got != null) { got.Migrated = false; Same(JToken.FromObject(got), SaveCodec.Read(SaveCodec.Write(got)), $"save {n} round trip"); }
            n++;
        }
        Same(JValue.CreateNull(), SaveCodec.Read("{not json"), "garbage text");

        // Bag filling: same numbers as the original's unit test.
        string Fill(Func<double, double> to) { var f = new Filler(0.07, () => 0.5); f.Start(); while (f.Level < to(f.Center) && !f.Update(0.01)) { } return f.Release(); }
        Same("crisp", Fill(c => c), "fill centre");
        Same("plain", Fill(c => c - 0.2), "fill low");
        Same("plain", Fill(_ => 2), "overflow");
        Same("tap", Fill(_ => 0.05), "tap");
        Same("12:00 AM", GameState.FormatClock(0), "midnight");
        Same("4:00 PM", GameState.FormatClock(963), "4 PM");

        Console.WriteLine($"{checks} checks, {fails} failed");
        return fails == 0 ? 0 : 1;
    }
}
