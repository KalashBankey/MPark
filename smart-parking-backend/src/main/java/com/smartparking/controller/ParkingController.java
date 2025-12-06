package com.smartparking.controller;

import com.smartparking.model.ParkingSpace;
import com.smartparking.service.ParkingService;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import com.smartparking.service.UserService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/parking")
@CrossOrigin(origins = "*")
public class ParkingController {

    private static final Logger log = LoggerFactory.getLogger(ParkingController.class);

    @Autowired
    private ParkingService parkingService;

    @Autowired
    private UserService userService;

    @PostMapping("/add")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<?> addParking(@RequestBody ParkingSpace payload) {
        // Enforce that the authenticated owner is the ownerId in payload (or set it if missing)
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getPrincipal() == null) return ResponseEntity.status(401).body(java.util.Map.of("error","unauthenticated"));
        Long authUserId;
        try { authUserId = Long.parseLong(String.valueOf(auth.getPrincipal())); } catch (Exception ex) { return ResponseEntity.status(401).body(java.util.Map.of("error","invalid auth principal")); }

        if (payload.getOwnerId() == null) {
            payload.setOwnerId(authUserId);
        } else if (!payload.getOwnerId().equals(authUserId)) {
            return ResponseEntity.status(403).body(java.util.Map.of("error","cannot add parking for another owner"));
        }

        var ownerOpt = userService.findById(payload.getOwnerId());
        if (ownerOpt.isEmpty()) return ResponseEntity.badRequest().body(java.util.Map.of("error","owner not found"));
        ParkingSpace saved = parkingService.addParking(payload);
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/register")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<?> registerParking(@RequestBody ParkingSpace payload) {
        return addParking(payload);
    }

    @DeleteMapping("/{id}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<?> deleteParking(@PathVariable Long id) {
        // ensure parking exists and authenticated owner matches
        var pOpt = parkingService.findById(id);
        if (pOpt.isEmpty()) return ResponseEntity.notFound().build();
        ParkingSpace space = pOpt.get();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getPrincipal() == null) return ResponseEntity.status(401).body(java.util.Map.of("error","unauthenticated"));
        Long authUserId;
        try { authUserId = Long.parseLong(String.valueOf(auth.getPrincipal())); } catch (Exception ex) { return ResponseEntity.status(401).body(java.util.Map.of("error","invalid auth principal")); }
        if (!authUserId.equals(space.getOwnerId())) return ResponseEntity.status(403).body(java.util.Map.of("error","not allowed to delete this parking"));

        boolean ok = parkingService.deleteById(id);
        if (!ok) return ResponseEntity.status(500).body(java.util.Map.of("error","delete failed"));
        return ResponseEntity.ok(java.util.Map.of("deleted", id));
    }

    @GetMapping("/all")
    public ResponseEntity<List<ParkingSpace>> getAll() {
        return ResponseEntity.ok(parkingService.getAll());
    }

    @GetMapping("/owner/{ownerId}")
    public ResponseEntity<List<ParkingSpace>> getByOwner(@PathVariable Long ownerId) {
        return ResponseEntity.ok(parkingService.getByOwner(ownerId));
    }

    @GetMapping("/nearby")
    public ResponseEntity<List<ParkingSpace>> nearby(
            @RequestParam double lat,
            @RequestParam double lng,
            @RequestParam(defaultValue = "2") double radiusKm) {
        try {
            log.debug("nearby called with lat={}, lng={}, radiusKm={}", lat, lng, radiusKm);
            if (Double.isNaN(lat) || Double.isNaN(lng) || Double.isNaN(radiusKm)) {
                return ResponseEntity.badRequest().build();
            }
            List<ParkingSpace> result = parkingService.findNearby(lat, lng, radiusKm);
            log.debug("nearby result count={}", result == null ? 0 : result.size());
            return ResponseEntity.ok(result == null ? java.util.Collections.emptyList() : result);
        } catch (Exception ex) {
            log.error("Error in nearby: {}", ex.getMessage(), ex);
            return ResponseEntity.status(500).body(java.util.Collections.emptyList());
        }
    }

    // SSE endpoint for realtime parking additions/updates
    @GetMapping("/stream")
    public SseEmitter streamParking() {
        return parkingService.registerEmitter();
    }

    // Update occupancy for a parking space (owner/IoT)
    @PostMapping("/{id}/occupancy")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<?> updateOccupancy(@PathVariable Long id, @RequestBody Map<String, Object> payload) {
        Object val = payload.get("occupied");
        if (val == null) return ResponseEntity.badRequest().body(Map.of("error", "occupied is required"));
        int occupied;
        if (val instanceof Number) occupied = ((Number) val).intValue();
        else {
            try { occupied = Integer.parseInt(val.toString()); } catch (NumberFormatException ex) {
                return ResponseEntity.badRequest().body(Map.of("error", "occupied must be a number"));
            }
        }
        // Owner authorization: ensure the authenticated owner owns this parking space
        var pOpt = parkingService.findById(id);
        if (pOpt.isEmpty()) return ResponseEntity.notFound().build();
        ParkingSpace space = pOpt.get();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getPrincipal() == null) return ResponseEntity.status(401).body(Map.of("error","unauthenticated"));
        Long authUserId;
        try { authUserId = Long.parseLong(String.valueOf(auth.getPrincipal())); } catch (Exception ex) { return ResponseEntity.status(401).body(Map.of("error","invalid auth principal")); }
        if (!authUserId.equals(space.getOwnerId())) return ResponseEntity.status(403).body(Map.of("error","not allowed to modify this parking"));

        ParkingSpace updated = parkingService.updateOccupancy(id, occupied);
        if (updated == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(updated);
    }
}
