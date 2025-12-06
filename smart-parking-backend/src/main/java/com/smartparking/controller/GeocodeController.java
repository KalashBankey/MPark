package com.smartparking.controller;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class GeocodeController {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    private static final long TTL_MILLIS = Duration.ofHours(24).toMillis();

    private static record Cached(double lat, double lng, String displayName, long ts) {}

    private final ConcurrentHashMap<String, Cached> forwardCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Cached> reverseCache = new ConcurrentHashMap<>();

    private static String ua() {
        return "smart-parking-backend/0.1 (contact: please-configure@example.com)";
    }

    @GetMapping("/geocode")
    public ResponseEntity<?> geocode(@RequestParam(name = "q") String q) {
        if (q == null || q.isBlank()) return ResponseEntity.badRequest().body(Map.of("error", "missing query"));
        final String key = q.trim().toLowerCase();
        Cached c = forwardCache.get(key);
        if (c != null && (Instant.now().toEpochMilli() - c.ts) < TTL_MILLIS) {
            return ResponseEntity.ok(Map.of("lat", c.lat, "lng", c.lng, "display_name", c.displayName));
        }

        try {
            String url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + URLEncoder.encode(q, StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("User-Agent", ua())
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> res = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 429) return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("error", "upstream rate limited"));
            if (res.statusCode() >= 400) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", "geocoding failed"));

            JsonNode arr = MAPPER.readTree(res.body());
            if (!arr.isArray() || arr.size() == 0) return ResponseEntity.ok(Map.of());
            JsonNode r = arr.get(0);
            double lat = r.has("lat") ? r.get("lat").asDouble() : 0.0;
            double lng = r.has("lon") ? r.get("lon").asDouble() : 0.0;
            String name = r.has("display_name") ? r.get("display_name").asText() : "";
            Cached newc = new Cached(lat, lng, name, Instant.now().toEpochMilli());
            forwardCache.put(key, newc);
            String revKey = String.format("%.6f,%.6f", lat, lng);
            reverseCache.putIfAbsent(revKey, newc);
            return ResponseEntity.ok(Map.of("lat", lat, "lng", lng, "display_name", name));
        } catch (IOException | InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", "geocoding error"));
        }
    }

    @GetMapping("/reverse")
    public ResponseEntity<?> reverse(@RequestParam(name = "lat") double lat, @RequestParam(name = "lng") double lng) {
        String key = String.format("%.6f,%.6f", lat, lng);
        Cached c = reverseCache.get(key);
        if (c != null && (Instant.now().toEpochMilli() - c.ts) < TTL_MILLIS) {
            return ResponseEntity.ok(Map.of("lat", c.lat, "lng", c.lng, "display_name", c.displayName));
        }
        try {
            String url = "https://nominatim.openstreetmap.org/reverse?format=json&lat=" + lat + "&lon=" + lng + "&zoom=18&addressdetails=0";
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("User-Agent", ua())
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> res = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 429) return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("error", "upstream rate limited"));
            if (res.statusCode() >= 400) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", "reverse geocoding failed"));

            JsonNode obj = MAPPER.readTree(res.body());
            String name = obj.has("display_name") ? obj.get("display_name").asText() : "";
            Cached newc = new Cached(lat, lng, name, Instant.now().toEpochMilli());
            reverseCache.put(key, newc);
            // also add to forward cache keyed by normalized display name to help future forward queries
            if (!name.isBlank()) forwardCache.putIfAbsent(name.trim().toLowerCase(), newc);
            return ResponseEntity.ok(Map.of("lat", lat, "lng", lng, "display_name", name));
        } catch (IOException | InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", "reverse geocoding error"));
        }
    }

    // periodic cleanup to prevent unbounded growth
    @Scheduled(fixedDelay = 60 * 60 * 1000) // every hour
    public void cleanup() {
        long now = Instant.now().toEpochMilli();
        forwardCache.forEach((k, v) -> { if (now - v.ts > TTL_MILLIS) forwardCache.remove(k, v); });
        reverseCache.forEach((k, v) -> { if (now - v.ts > TTL_MILLIS) reverseCache.remove(k, v); });
    }
}
