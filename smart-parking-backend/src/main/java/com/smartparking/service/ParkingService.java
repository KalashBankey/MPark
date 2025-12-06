package com.smartparking.service;

import com.smartparking.model.ParkingSpace;
import com.smartparking.repository.ParkingSpaceRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;

@Service
public class ParkingService {

    @Autowired
    private ParkingSpaceRepository parkingRepo;

    // SSE clients
    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    public ParkingSpace addParking(ParkingSpace p) {
        if (p.getOccupied() < 0) p.setOccupied(0);
        if (p.getLastUpdated() == null) p.setLastUpdated(Instant.now());
        ParkingSpace saved = parkingRepo.save(p);
        notifyParkingEvent("parking-added", saved);
        return saved;
    }

    public List<ParkingSpace> getAll() {
        return parkingRepo.findAll();
    }

    public List<ParkingSpace> getByOwner(Long ownerId) {
        return parkingRepo.findByOwnerId(ownerId);
    }

    public java.util.Optional<ParkingSpace> findById(Long id) {
        return parkingRepo.findById(id);
    }

    public boolean deleteById(Long id) {
        java.util.Objects.requireNonNull(id, "id");
        var opt = parkingRepo.findById(id);
        if (opt.isEmpty()) return false;
        ParkingSpace p = opt.get();
        parkingRepo.deleteById(id);
        // notify clients that a parking was removed
        notifyParkingEvent("parking-removed", p);
        return true;
    }

    public List<ParkingSpace> findNearby(double lat, double lng, double radiusKm) {
        return parkingRepo.findAll().stream()
            .filter(p -> distanceKm(lat, lng, p.getLatitude(), p.getLongitude()) <= radiusKm)
            .collect(Collectors.toList());
    }

    public ParkingSpace updateOccupancy(Long id, int occupied) {
        java.util.Objects.requireNonNull(id, "id");
        var opt = parkingRepo.findById(id);
        if (opt.isEmpty()) return null;
        ParkingSpace p = opt.get();
        p.setOccupied(occupied);
        p.setLastUpdated(Instant.now());
        ParkingSpace saved = parkingRepo.save(p);
        notifyParkingEvent("parking-updated", saved);
        return saved;
    }

    // SSE registration - called by controller
    public SseEmitter registerEmitter() {
        SseEmitter emitter = new SseEmitter(Long.MAX_VALUE);
        emitters.add(emitter);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> emitters.remove(emitter));
        return emitter;
    }

    private void notifyParkingEvent(String eventName, ParkingSpace p) {
        java.util.Objects.requireNonNull(eventName, "eventName");
        java.util.Objects.requireNonNull(p, "parking");
        List<SseEmitter> dead = new ArrayList<>();
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(p));
            } catch (IOException ex) {
                dead.add(emitter);
            }
        }
        emitters.removeAll(dead);
    }

    private double distanceKm(double lat1, double lon1, double lat2, double lon2) {
        final int R = 6371;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                   Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) *
                   Math.sin(dLon/2) * Math.sin(dLon/2);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c;
    }
}
