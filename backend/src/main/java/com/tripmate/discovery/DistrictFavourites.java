package com.tripmate.discovery;

import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Places travellers mention most for each Indian city, district and state, from
 * {@code discovery/district-favourites.tsv} (state, district, place, local name, mentions, cities searched).
 * A search for a city lists the favourites found for that city first, a search for a district lists that district's,
 * and a search for a state lists the state's most-mentioned places first; most-mentioned first within each.
 */
@Service
@Slf4j
public class DistrictFavourites {
    static final String RESOURCE = "discovery/district-favourites.tsv";
    /** Optional map locations (state, district, place, latitude, longitude, OSM id or est-H/est-M/est-A), © OpenStreetMap contributors (ODbL). */
    static final String GEO_RESOURCE = "discovery/district-favourites-geo.tsv";

    public record Favourite(String state, String district, String name, String localName, int mentions, List<String> cities,
                            Double latitude, Double longitude, boolean approximate) {
        public Favourite(String state, String district, String name, String localName, int mentions, List<String> cities) {
            this(state, district, name, localName, mentions, cities, null, null, false);
        }
        public Favourite(String state, String district, String name, String localName, int mentions, List<String> cities,
                         Double latitude, Double longitude) {
            this(state, district, name, localName, mentions, cities, latitude, longitude, false);
        }
        public boolean mapped() { return latitude != null && longitude != null; }
        /** Kept for callers that only need the Tamil/Hindi/... name. */
        public String tamilName() { return localName; }
    }

    /** Other names a place is searched by (normalised key to normalised key). */
    private static final Map<String, String> ALIASES = Map.of("udhagamandalam", "ooty", "ootacamund", "ooty", "udhagai", "ooty",
            "bangalore", "bengaluru", "bombay", "mumbai", "madras", "chennai", "calcutta", "kolkata", "pondicherry", "puducherry",
            "trivandrum", "thiruvananthapuram", "cochin", "kochi");

    private volatile Index index;

    private record Index(Map<String, List<Favourite>> byCity, Map<String, List<Favourite>> byDistrict, Map<String, List<Favourite>> byState) {}

    public List<Favourite> forSearch(String query) { return forSearch(query, null); }

    /**
     * The favourites to list first for this search, most-mentioned first; empty when the search is none of a listed
     * city, district or state. A city shared by two states (Udaipur) is narrowed to {@code stateHint} when it names one.
     */
    public List<Favourite> forSearch(String query, String stateHint) {
        if (query == null || query.isBlank()) return List.of();
        Index ix = index();
        String term = key(query.split(",")[0]);
        if (term.isEmpty()) return List.of();
        term = ALIASES.getOrDefault(term, term);
        List<Favourite> hits = ix.byCity().get(term);
        if (hits == null) hits = ix.byDistrict().get(districtKey(term));
        if (hits == null) hits = ix.byState().get(stateKey(term));
        if (hits == null) return List.of();
        return narrow(hits, stateHint);
    }

    private static List<Favourite> narrow(List<Favourite> hits, String stateHint) {
        if (stateHint == null || stateHint.isBlank()) return hits;
        String want = stateKey(stateHint);
        if (hits.stream().map(f -> stateKey(f.state())).distinct().count() < 2) return hits;
        List<Favourite> same = hits.stream().filter(f -> stateKey(f.state()).equals(want)).toList();
        return same.isEmpty() ? hits : same;
    }

    /** The places of a favourite's cities (each entry split into the names it can be searched by). */
    static List<String> cityNames(Favourite f) {
        List<String> out = new ArrayList<>();
        for (String c : f.cities()) out.addAll(cityKeys(c));
        return out;
    }

    /** "Andaman (Port Blair)" is searched as Andaman or Port Blair, "Lachung / Lachen" as either; "(various)" is no city. */
    private static List<String> cityKeys(String raw) {
        String lower = raw.toLowerCase(Locale.ROOT);
        if (lower.contains("various") || lower.contains("districts)")) return List.of();
        List<String> out = new ArrayList<>();
        java.util.regex.Matcher paren = java.util.regex.Pattern.compile("\\(([^)]*)\\)").matcher(raw);
        while (paren.find()) add(out, paren.group(1));
        String outside = raw.replaceAll("\\([^)]*\\)", " ");
        for (String part : outside.split("/")) add(out, part);
        return out;
    }

    private static void add(List<String> out, String s) {
        String k = key(s);
        if (!k.isEmpty() && !out.contains(k)) out.add(k);
    }

    /** "Nilgiris", "The Nilgiris", "Nilgiri" and "Nilgiris district" all name the Nilgiris. */
    private static String districtKey(String name) {
        String k = key(name).replaceFirst("^the ", "").replaceFirst(" district$", "");
        return k.endsWith("s") ? k.substring(0, k.length() - 1) : k;
    }

    /** "Tamil Nadu" and "Tamilnadu" are one state. */
    private static String stateKey(String name) { return key(name).replace(" ", ""); }

    private static String key(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N} ]", " ").replaceAll("\\s+", " ").trim();
    }

    private Index index() {
        Index ix = index;
        if (ix != null) return ix;
        synchronized (this) {
            if (index != null) return index;
            List<Favourite> all = new ArrayList<>();
            Map<String, double[]> geo = readGeo();
            ClassPathResource file = new ClassPathResource(RESOURCE);
            if (file.exists()) {
                try (BufferedReader in = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = in.readLine()) != null) {
                        if (line.isBlank() || line.startsWith("#")) continue;
                        String[] c = line.split("\t", -1);
                        if (c.length < 6) continue;
                        int mentions;
                        try { mentions = Integer.parseInt(c[4].trim()); } catch (NumberFormatException ex) { continue; }
                        List<String> cities = Arrays.stream(c[5].split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
                        double[] at = geo.get(geoKey(c[0].trim(), c[1].trim(), c[2].trim()));
                        all.add(new Favourite(c[0].trim(), c[1].trim(), c[2].trim(), c[3].trim(), mentions, cities,
                                at == null ? null : at[0], at == null ? null : at[1], at != null && at.length > 2 && at[2] > 0));
                    }
                } catch (Exception ex) {
                    log.warn("District favourites {} unavailable: {}", RESOURCE, ex.getClass().getSimpleName());
                }
            }
            // Most-mentioned first; the file order (already by mentions) breaks ties.
            all.sort(Comparator.comparingInt(Favourite::mentions).reversed());
            Map<String, List<Favourite>> byCity = new HashMap<>(), byDistrict = new HashMap<>(), byState = new HashMap<>();
            for (Favourite f : all) {
                for (String city : cityNames(f)) byCity.computeIfAbsent(city, k -> new ArrayList<>()).add(f);
                // "Kerala (statewide posters)" is a state-level bucket, not a district people search for.
                if (!f.district().toLowerCase(Locale.ROOT).contains("statewide"))
                    byDistrict.computeIfAbsent(districtKey(f.district()), k -> new ArrayList<>()).add(f);
                byState.computeIfAbsent(stateKey(f.state()), k -> new ArrayList<>()).add(f);
            }
            index = new Index(freeze(byCity), freeze(byDistrict), freeze(byState));
            return index;
        }
    }

    private static String geoKey(String state, String district, String name) {
        return (state + "|" + district + "|" + name).toLowerCase(Locale.ROOT);
    }

    private Map<String, double[]> readGeo() {
        Map<String, double[]> geo = new HashMap<>();
        ClassPathResource file = new ClassPathResource(GEO_RESOURCE);
        if (!file.exists()) return geo;
        try (BufferedReader in = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = in.readLine()) != null) {
                if (line.isBlank() || line.startsWith("#")) continue;
                String[] c = line.split("	", -1);
                if (c.length < 5) continue;
                // A sixth column of est-A marks an area-level position (nearest town or district hub), not the place itself.
                boolean area = c.length > 5 && "est-A".equals(c[5].trim());
                try { geo.put(geoKey(c[0].trim(), c[1].trim(), c[2].trim()), new double[]{Double.parseDouble(c[3]), Double.parseDouble(c[4]), area ? 1 : 0}); }
                catch (NumberFormatException ignored) { /* skip a bad row */ }
            }
        } catch (Exception ex) {
            log.warn("District favourites locations {} unavailable: {}", GEO_RESOURCE, ex.getClass().getSimpleName());
        }
        return geo;
    }

    private static Map<String, List<Favourite>> freeze(Map<String, List<Favourite>> m) {
        Map<String, List<Favourite>> out = new HashMap<>();
        m.forEach((k, v) -> out.put(k, List.copyOf(v)));
        return Map.copyOf(out);
    }
}
