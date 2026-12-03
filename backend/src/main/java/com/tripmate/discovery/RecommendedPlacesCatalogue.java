package com.tripmate.discovery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tripmate.discovery.provider.GeocodedDestination;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.util.*;

/**
 * Suttru's bundled list of up to 30 recommended places for each Indian destination
 * (built from Wikivoyage, Wikidata and a small set of reviewed additions).
 * Loaded once from {@code discovery/recommended-places.json}. Places travellers shared on Instagram travel posts
 * ({@code discovery/instagram-places.json}, source "ig") are added to the same destination lists, each with the
 * trip types (adventure, family, friends, couple) it suits and, where one could be found, its map location.
 */
@Service
@Slf4j
public class RecommendedPlacesCatalogue {
    static final String RESOURCE = "discovery/recommended-places.json";
    static final String INSTAGRAM_RESOURCE = "discovery/instagram-places.json";
    public static final String SOURCE_INSTAGRAM = "ig";

    private volatile Map<String, Destination> byName;
    private volatile List<Destination> all;

    public record Place(String name, String category, String wikidataId, boolean verified, String source, Double latitude, Double longitude,
                        List<String> tripTypes) {
        public Place {
            tripTypes = tripTypes == null ? List.of() : List.copyOf(tripTypes);
        }
        public Place(String name, String category, String wikidataId, boolean verified, String source, Double latitude, Double longitude) {
            this(name, category, wikidataId, verified, source, latitude, longitude, List.of());
        }
        public boolean fromInstagram() { return SOURCE_INSTAGRAM.equals(source); }
        public boolean mapped() { return latitude != null && longitude != null; }
        public boolean activity() { return "A".equals(category); }
    }

    public record Destination(String title, String state, Double latitude, Double longitude, String guideUrl, List<Place> places) {}

    /** The destination's list, matched by name (city, then the first part of the display name) or nearest centre. */
    public Optional<Destination> forDestination(String query, GeocodedDestination destination) {
        if (destination == null || !destination.isIndia()) return Optional.empty();
        load();
        List<String> names = new ArrayList<>();
        if (query != null && !query.isBlank()) names.add(query.split(",")[0].trim());
        names.addAll(candidates(destination));
        for (String candidate : names) {
            Destination hit = byName.get(WikivoyageGuideService.normalize(candidate));
            if (hit != null && near(hit, destination, 40)) return Optional.of(hit);
        }
        // Fall back to the nearest catalogue destination within NEAREST_FALLBACK_KM (e.g. a neighbourhood,
        // or a district such as Coorg whose main town Madikeri is ~12 km from its centre). Only destinations
        // with known coordinates qualify: one without them is not "near" anything, otherwise a search for
        // Coorg was served Goa's list.
        return all.stream()
                .filter(d -> d.latitude() != null && d.longitude() != null && distance(d, destination) <= NEAREST_FALLBACK_KM)
                .min(Comparator.comparingDouble(d -> distance(d, destination)));
    }

    static final double NEAREST_FALLBACK_KM = 15;

    /** The catalogue's entry for a place of the same name in any of these cities (preferring one with a map location). */
    public Optional<Place> lookup(String name, Collection<String> cityTitles) {
        load();
        Place found = null;
        for (String city : cityTitles) {
            Destination d = byName.get(WikivoyageGuideService.normalize(city));
            if (d == null) continue;
            for (Place p : d.places()) {
                if (!sameName(p.name(), name, d.title())) continue;
                if (p.mapped()) return Optional.of(p);
                if (found == null) found = p;
            }
        }
        return Optional.ofNullable(found);
    }

    private List<String> candidates(GeocodedDestination destination) {
        List<String> names = new ArrayList<>();
        if (destination.city() != null && !destination.city().isBlank()) names.add(destination.city());
        String display = destination.displayName() == null ? "" : destination.displayName();
        for (String part : display.split(",")) if (!part.isBlank()) names.add(part.trim());
        return names;
    }

    private boolean near(Destination d, GeocodedDestination g, double km) {
        return d.latitude() == null || d.longitude() == null || distance(d, g) <= km;
    }

    private double distance(Destination d, GeocodedDestination g) {
        if (d.latitude() == null || d.longitude() == null) return Double.MAX_VALUE;
        return WikivoyageGuideService.distanceKm(d.latitude(), d.longitude(), g.latitude().doubleValue(), g.longitude().doubleValue());
    }

    private static final Set<String> STOP = Set.of("the", "of", "at", "in", "on", "and", "by", "to", "government", "govt",
            "boating", "boat", "house", "ride", "rides", "sunrise", "sunset", "evening", "morning", "tour", "tours", "visit");
    private static final Set<String> GENERIC = Set.of("lake", "fall", "temple", "garden", "park", "church", "museum", "fort", "palace",
            "beach", "dam", "cave", "hill", "peak", "point", "view", "viewpoint", "river", "ashram", "ghat", "market", "bridge", "mandir",
            "road", "complex", "area", "valley", "forest", "island", "statue", "memorial", "tomb", "mosque", "masjid", "monastery",
            "cathedral", "zoo", "national", "sanctuary", "wildlife", "reserve", "mahal", "sagar");
    private static final Map<String, String> SYN = Map.of("gufa", "cave", "spot", "point", "gardens", "garden", "falls", "fall",
            "waterfalls", "fall", "waterfall", "fall", "jumping", "jump", "caves", "cave");

    private static List<String> core(String name, String city) {
        Set<String> cityWords = new HashSet<>(Arrays.asList(WikivoyageGuideService.normalize(city).split(" ")));
        List<String> out = new ArrayList<>();
        for (String w : WikivoyageGuideService.normalize(name).split(" ")) {
            String word = SYN.getOrDefault(w, w.endsWith("ing") && w.length() > 5 ? w.substring(0, w.length() - 3) : w);
            if (word.length() >= 3 && !STOP.contains(word) && !cityWords.contains(word)) out.add(word);
        }
        return out;
    }

    /** True when two names refer to the same place (spelling variants, type words, extra descriptive words). */
    public static boolean sameName(String a, String b, String city) {
        String x = WikivoyageGuideService.normalize(a), y = WikivoyageGuideService.normalize(b);
        if (x.isBlank() || y.isBlank()) return false;
        if (x.equals(y)) return true;
        List<String> ca = core(a, city), cb = core(b, city);
        List<String> small = ca.size() <= cb.size() ? ca : cb, big = small == ca ? cb : ca;
        if (small.isEmpty() || small.stream().allMatch(GENERIC::contains)) return false;
        return new HashSet<>(big).containsAll(small);
    }

    private void load() {
        if (byName != null) return;
        synchronized (this) {
            if (byName != null) return;
            List<Destination> list = new ArrayList<>(read(RESOURCE));
            for (Destination extra : read(INSTAGRAM_RESOURCE)) merge(list, extra);
            Map<String, Destination> names = new HashMap<>();
            for (Destination dest : list) {
                String title = dest.title().replaceAll("\\s*\\(.*\\)\\s*$", "");
                names.putIfAbsent(WikivoyageGuideService.normalize(title), dest);
                names.putIfAbsent(WikivoyageGuideService.normalize(dest.title()), dest);
            }
            all = List.copyOf(list);
            byName = Map.copyOf(names);
        }
    }

    private List<Destination> read(String resource) {
        ClassPathResource file = new ClassPathResource(resource);
        if (!file.exists()) return List.of();
        List<Destination> list = new ArrayList<>();
        try (InputStream in = file.getInputStream()) {
            JsonNode root = new ObjectMapper().readTree(in);
            for (JsonNode d : root.path("destinations")) {
                List<Place> places = new ArrayList<>();
                for (JsonNode p : d.path("places")) {
                    List<String> types = new ArrayList<>();
                    for (JsonNode t : p.path("tt")) types.add(t.asText());
                    places.add(new Place(p.path("n").asText(), p.path("c").asText("S"), p.hasNonNull("q") ? p.path("q").asText() : null,
                            p.path("v").asInt() == 1, p.path("s").asText("sx"),
                            p.hasNonNull("la") ? p.path("la").asDouble() : null, p.hasNonNull("lo") ? p.path("lo").asDouble() : null, types));
                }
                list.add(new Destination(d.path("title").asText(), d.path("state").asText(""),
                        d.hasNonNull("lat") ? d.path("lat").asDouble() : null, d.hasNonNull("lon") ? d.path("lon").asDouble() : null,
                        d.path("guide").asText(""), List.copyOf(places)));
            }
        } catch (Exception ex) {
            log.warn("Recommended places catalogue {} unavailable: {}", resource, ex.getClass().getSimpleName());
        }
        return list;
    }

    private static String bareTitle(String title) {
        return WikivoyageGuideService.normalize(title.replaceAll("\\s*\\(.*\\)\\s*$", ""));
    }

    /** Adds the extra destination's places after the existing list of the same destination, or as a new destination. */
    private static void merge(List<Destination> list, Destination extra) {
        String key = bareTitle(extra.title());
        int target = -1;
        double nearest = NEAREST_FALLBACK_KM;
        for (int i = 0; i < list.size(); i++) {
            Destination d = list.get(i);
            boolean located = d.latitude() != null && d.longitude() != null && extra.latitude() != null && extra.longitude() != null;
            double km = located ? WikivoyageGuideService.distanceKm(d.latitude(), d.longitude(), extra.latitude(), extra.longitude()) : Double.MAX_VALUE;
            // Same name within 40 km is the same destination; otherwise only a destination within the nearest-fallback
            // distance is (Coorg and its main town Madikeri), so neighbouring towns keep their own lists.
            if (bareTitle(d.title()).equals(key) && (!located || km <= 40)) { target = i; break; }
            if (km <= nearest) { nearest = km; target = i; }
        }
        if (target < 0) { list.add(extra); return; }
        Destination d = list.get(target);
        List<Place> places = new ArrayList<>(d.places());
        for (Place add : extra.places()) {
            if (places.stream().noneMatch(have -> sameName(have.name(), add.name(), d.title()))) places.add(add);
        }
        list.set(target, new Destination(d.title(), d.state(), d.latitude(), d.longitude(), d.guideUrl(), List.copyOf(places)));
    }
}
