package com.smartparking.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "parking_spaces")
public class ParkingSpace {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long ownerId; // simple FK reference

    private String title;
    private double latitude;
    private double longitude;
    private int capacity;
    private double rate;
    @Column(length = 1000)
    private String description;

    private String vehicleTypes;
    
    // current occupied slots (aggregate)
    private int occupied = 0;

    private Instant lastUpdated;

    public ParkingSpace() {}

    public ParkingSpace(Long ownerId, String title, double latitude, double longitude,
                        int capacity, double rate, String description, String vehicleTypes) {
        this.ownerId = ownerId;
        this.title = title;
        this.latitude = latitude;
        this.longitude = longitude;
        this.capacity = capacity;
        this.rate = rate;
        this.description = description;
        this.vehicleTypes = vehicleTypes;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getOwnerId() { return ownerId; }
    public void setOwnerId(Long ownerId) { this.ownerId = ownerId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public double getLatitude() { return latitude; }
    public void setLatitude(double latitude) { this.latitude = latitude; }
    public double getLongitude() { return longitude; }
    public void setLongitude(double longitude) { this.longitude = longitude; }
    public int getCapacity() { return capacity; }
    public void setCapacity(int capacity) { this.capacity = capacity; }
    public double getRate() { return rate; }
    public void setRate(double rate) { this.rate = rate; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getVehicleTypes() { return vehicleTypes; }
    public void setVehicleTypes(String vehicleTypes) { this.vehicleTypes = vehicleTypes; }

    public int getOccupied() { return occupied; }
    public void setOccupied(int occupied) { this.occupied = occupied; }

    public Instant getLastUpdated() { return lastUpdated; }
    public void setLastUpdated(Instant lastUpdated) { this.lastUpdated = lastUpdated; }

    @Transient
    public int getAvailable() { return Math.max(0, capacity - occupied); }
}
