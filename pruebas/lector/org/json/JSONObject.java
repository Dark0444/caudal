package org.json;
import java.util.*;
public class JSONObject {
  private final Map<String,Object> m = new LinkedHashMap<>();
  public JSONObject put(String k, Object v) throws JSONException { m.put(k,v); return this; }
  public JSONObject put(String k, double v) throws JSONException { m.put(k,v); return this; }
  public JSONObject put(String k, long v) throws JSONException { m.put(k,v); return this; }
  public JSONObject put(String k, boolean v) throws JSONException { m.put(k,v); return this; }
  public Object opt(String k){ return m.get(k); }
  public String optString(String k){ Object o=m.get(k); return o==null?"":String.valueOf(o); }
  public double optDouble(String k,double d){ Object o=m.get(k); return o instanceof Number?((Number)o).doubleValue():d; }
  public String toString(){ return m.toString(); }
}
