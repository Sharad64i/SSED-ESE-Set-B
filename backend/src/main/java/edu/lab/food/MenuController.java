package edu.lab.food;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class MenuController {
  private final List<Map<String,Object>> menu = new CopyOnWriteArrayList<>(List.of(
    Map.of("id",1,"name","Margherita Pizza","price",249),
    Map.of("id",2,"name","Veg Burger","price",129),
    Map.of("id",3,"name","Pasta Alfredo","price",199)));
  @GetMapping("/menu") public List<Map<String,Object>> menu() { return menu; }
  @PostMapping("/orders") public Map<String,Object> order(@RequestBody Map<String,Object> body) {
    return Map.of("message","Demo order received","orderId","FOOD-"+System.currentTimeMillis(),"items",body.getOrDefault("items",List.of()));
  }
  @GetMapping("/health") public Map<String,String> health() { return Map.of("status","ok"); }
  @GetMapping("/slow") public Map<String,Object> slow(@RequestParam(defaultValue="1500") long ms) throws InterruptedException {
    long delay = Math.max(0, Math.min(ms, 10000));
    Thread.sleep(delay);
    return Map.of("message","Simulated slow response","delayMs",delay);
  }
  @GetMapping("/fail") public ResponseEntity<Map<String,String>> fail() {
    return ResponseEntity.status(500).body(Map.of("error","Simulated server error for monitoring demonstration"));
  }
}

@RestController
class HealthController {
  @GetMapping("/health") public Map<String,String> health() { return Map.of("status","ok"); }
}
